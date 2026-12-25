import { cookies } from "next/headers";
import { Suspense } from "react";
import { Watch, WatchSkeleton } from "@/components/Watch.js";
import { builtinById } from "@/lib/lineup.js";
import { CHANNEL_COOKIE } from "@/lib/prefsKey.js";
import { requestTime } from "@/lib/requestTime.js";

const isKnownChannel = (id) => typeof id === "string" && Object.hasOwn(builtinById, id);
const first = (v) => (Array.isArray(v) ? v[0] : v) ?? null;

export default function WatchPage({ searchParams }) {
  return (
    <Suspense fallback={<WatchSkeleton />}>
      <WatchForRequest searchParams={searchParams} />
    </Suspense>
  );
}

/** Resolves the channel on the server (?ch= first, then the viewer's last channel) so the first paint is already right. */
async function WatchForRequest({ searchParams }) {
  const [params, jar, serverNowMs] = await Promise.all([searchParams, cookies(), requestTime()]);
  const linked = first(params.ch);
  const src = first(params.src);
  const remembered = jar.get(CHANNEL_COOKIE)?.value;

  let initialChannelId = null;
  if (isKnownChannel(linked)) initialChannelId = linked;
  else if (!src && isKnownChannel(remembered)) initialChannelId = remembered;

  const resumed = initialChannelId !== null && initialChannelId === remembered && !isKnownChannel(linked);
  const liveFormat = first(params.fmt) === "dash" ? "dash" : "hls";
  return <Watch serverNowMs={serverNowMs} initialChannelId={initialChannelId} customSrc={src} resumed={resumed} liveFormat={liveFormat} />;
}
