import { Suspense } from "react";
import { requestTime } from "@/lib/requestTime.js";
import { Guide, GuideSkeleton } from "./Guide.js";

export const metadata = {
  title: "TV Guide",
  description: "What's on every MyFAST channel now and for the next eight hours.",
};

export default function GuidePage() {
  return (
    <Suspense fallback={<GuideSkeleton />}>
      <GuideForRequest />
    </Suspense>
  );
}

async function GuideForRequest() {
  return <Guide serverNowMs={await requestTime()} />;
}
