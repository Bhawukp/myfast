import { StudioLoader } from "./StudioLoader.js";
import styles from "./studio.module.css";

export const metadata = {
  title: "Creator Studio",
  description: "Add ad breaks, messages, translated subtitles and a dub to your own video, then save an MP4. Everything happens in your browser; nothing is uploaded.",
};

export default function StudioPage() {
  return (
    <div className={`shell ${styles.page}`}>
      <StudioLoader />
    </div>
  );
}
