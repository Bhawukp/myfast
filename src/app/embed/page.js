import { EmbedLoader } from "./EmbedLoader.js";
import styles from "./embed.module.css";

export const metadata = {
  title: "Embedded channel",
  robots: { index: false },
};

/** Player only, for <iframe> embeds: /embed?ch=open-cinema or /embed#<user channel payload>. */
export default function EmbedPage() {
  return (
    <main className={styles.page}>
      <EmbedLoader />
    </main>
  );
}
