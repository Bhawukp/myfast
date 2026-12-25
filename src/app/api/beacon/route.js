/**
 * Ad beacon endpoint. Players POST the standard VAST events (impression, start, quartiles, complete)
 * here as each stitched spot plays. MyFAST keeps no database, so the endpoint validates and logs one
 * line per beacon (visible in the hosting provider's logs) and answers 204, like an ad server's pixel.
 * No cookies, no IPs or user identifiers are stored.
 */
const EVENTS = new Set(["impression", "start", "firstQuartile", "midpoint", "thirdQuartile", "complete"]);
const ID = /^[a-z0-9-]{1,64}$/;

export async function POST(request) {
  let data = null;
  try {
    const text = await request.text();
    if (text.length <= 1024) data = JSON.parse(text);
  } catch {
    data = null;
  }
  if (!data || !EVENTS.has(data.event) || !ID.test(data.adId ?? "") || !ID.test(data.channelId ?? "")) {
    return new Response(null, { status: 400 });
  }
  console.log(`beacon ${data.channelId} ${data.adId} ${data.event}`);
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
