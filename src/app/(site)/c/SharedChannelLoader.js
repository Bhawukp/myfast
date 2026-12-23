"use client";

import dynamic from "next/dynamic";
import { WatchSkeleton } from "@/components/Watch.js";

/** The channel is in location.hash, which only exists in the browser. */
const SharedChannel = dynamic(() => import("./SharedChannel.js").then((m) => m.SharedChannel), { ssr: false, loading: () => <WatchSkeleton /> });

export function SharedChannelLoader() {
  return <SharedChannel />;
}
