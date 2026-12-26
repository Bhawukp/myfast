import { Qoe } from "./Qoe.js";

export const metadata = {
  title: "Stream quality",
  description: "Startup time, stalls, quality switches and dropped frames for every stream you've watched, measured on your device.",
};

export default function QoePage() {
  return <Qoe />;
}
