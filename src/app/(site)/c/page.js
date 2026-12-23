import { SharedChannelLoader } from "./SharedChannelLoader.js";

export const metadata = {
  title: "Shared channel",
  description: "A 24/7 channel someone made with MyFAST.",
  // The channel lives in the link's #fragment, which servers and crawlers never see.
  robots: { index: false },
};

export default function SharedChannelPage() {
  return <SharedChannelLoader />;
}
