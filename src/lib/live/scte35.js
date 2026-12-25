/**
 * Minimal SCTE-35 encoder: a splice_info_section carrying one splice_insert, the cue a broadcaster puts
 * in the stream to say "an ad break starts now and lasts N seconds" (out) or "back to the programme" (in).
 * Real ad servers and players (AWS MediaTailor, Google DAI, Shaka, hls.js) read these bytes.
 *
 * Layout (ANSI/SCTE 35 2022, section 9.6 / 9.7.3), immediate splice, no descriptors:
 *   table_id 0xFC | section_syntax 0 | private 0 | sap_type 3 | section_length(12)
 *   protocol_version 0 | encrypted 0 | algorithm 0 | pts_adjustment(33) 0 | cw_index 0 | tier 0xFFF
 *   splice_command_length(12) | splice_command_type 5 | splice_insert() | descriptor_loop_length 0 | CRC_32
 */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i << 24;
    for (let k = 0; k < 8; k++) c = c & 0x80000000 ? (c << 1) ^ 0x04c11db7 : c << 1;
    table[i] = c >>> 0;
  }
  return table;
})();

/** CRC-32/MPEG-2 (poly 0x04C11DB7, init 0xFFFFFFFF, no reflection, no final xor). */
export function crc32mpeg(bytes) {
  let crc = 0xffffffff;
  for (const b of bytes) crc = ((crc << 8) ^ CRC_TABLE[((crc >>> 24) ^ b) & 0xff]) >>> 0;
  return crc;
}

/**
 * @param {{ eventId: number, out: boolean, durationSec?: number, programId?: number, availNum?: number, availsExpected?: number }} o
 * @returns {Uint8Array}
 */
export function spliceInsert({ eventId, out, durationSec = 0, programId = 1, availNum = 0, availsExpected = 0 }) {
  const cmd = [];
  const u32 = (v) => cmd.push((v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff);
  u32(eventId >>> 0);
  cmd.push(0x7f); // splice_event_cancel_indicator 0, reserved
  const hasDuration = out && durationSec > 0;
  // out_of_network | program_splice | duration_flag | splice_immediate | event_id_compliance | reserved(3)
  cmd.push((out ? 0x80 : 0) | 0x40 | (hasDuration ? 0x20 : 0) | 0x10 | 0x08 | 0x07);
  if (hasDuration) {
    const ticks = Math.round(durationSec * 90000);
    const hi = Math.floor(ticks / 2 ** 32) & 1;
    // auto_return 1, reserved 6 bits, then the 33-bit duration
    cmd.push(0x80 | 0x7e | hi, (ticks >>> 24) & 0xff, (ticks >>> 16) & 0xff, (ticks >>> 8) & 0xff, ticks & 0xff);
  }
  cmd.push((programId >> 8) & 0xff, programId & 0xff, availNum & 0xff, availsExpected & 0xff);

  const body = [
    0x00, // protocol_version
    0x00, 0x00, 0x00, 0x00, 0x00, // encrypted 0, algorithm 0, pts_adjustment 0 (33 bits)
    0x00, // cw_index
    0xff, 0xf0 | ((cmd.length >> 8) & 0x0f), cmd.length & 0xff, // tier 0xFFF, splice_command_length
    0x05, // splice_insert
    ...cmd,
    0x00, 0x00, // descriptor_loop_length
  ];
  const sectionLength = body.length + 4;
  const head = [0xfc, 0x30 | ((sectionLength >> 8) & 0x0f), sectionLength & 0xff];
  const bytes = [...head, ...body];
  const crc = crc32mpeg(bytes);
  bytes.push((crc >>> 24) & 0xff, (crc >>> 16) & 0xff, (crc >>> 8) & 0xff, crc & 0xff);
  return Uint8Array.from(bytes);
}

export const toHex = (bytes) => `0x${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("").toUpperCase()}`;
export const toBase64 = (bytes) => btoa(String.fromCharCode(...bytes));
