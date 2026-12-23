import { test } from "node:test";
import assert from "node:assert/strict";
import { normaliseSource, splitPasted, titleFromUrl } from "../src/lib/sources.js";

test("accepts direct files and detects the protocol", () => {
  const r = normaliseSource(" https://cdn.test/films/my_short-film.mp4 ");
  assert.deepEqual([r.ok, r.protocol, r.title], [true, "mp4", "My short film"]);
  assert.equal(normaliseSource("https://cdn.test/hls/master.m3u8").protocol, "hls");
});

test("rewrites share links to direct files", () => {
  assert.equal(normaliseSource("https://www.dropbox.com/s/abc/clip.mp4?dl=0").url, "https://www.dropbox.com/s/abc/clip.mp4?raw=1");
  assert.equal(normaliseSource("https://drive.google.com/file/d/FILE123/view?usp=sharing").url, "https://drive.google.com/uc?export=download&id=FILE123");
  assert.equal(normaliseSource("https://github.com/me/repo/blob/main/v.mp4").url, "https://raw.githubusercontent.com/me/repo/main/v.mp4");
});

test("explains links that can't be streamed", () => {
  assert.match(normaliseSource("https://www.youtube.com/watch?v=x").error, /YouTube links are web pages/);
  assert.match(normaliseSource("https://archive.org/details/foo").error, /Download options/);
  assert.match(normaliseSource("ftp://x.test/a.mp4").error, /http\(s\)/);
  assert.match(normaliseSource("not a link").error, /Not a web link/);
});

test("warns about insecure links", () => {
  assert.match(normaliseSource("http://cdn.test/a.mp4").notes.join(), /isn't secure/);
});

test("splits pasted blocks and ignores generic file names for titles", () => {
  assert.deepEqual(splitPasted("https://a.test/1.mp4\n https://a.test/2.mp4, https://a.test/3.mp4"), ["https://a.test/1.mp4", "https://a.test/2.mp4", "https://a.test/3.mp4"]);
  assert.equal(titleFromUrl("https://a.test/x/master.m3u8"), "");
});
