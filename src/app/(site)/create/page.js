import { CreatorLoader } from "./CreatorLoader.js";
import styles from "./create.module.css";

export const metadata = {
  title: "Make a channel",
  description: "Turn videos you already host into a free 24/7 TV channel with a guide and a link to share. No uploads, no account.",
};

export default function CreatePage() {
  return (
    <div className={`shell ${styles.page}`}>
      <header className={styles.head}>
        <p className="label">Create</p>
        <h1 className={`display ${styles.title}`}>Make your own channel</h1>
        <p className={styles.lede}>
          Paste links to videos you host. MyFAST checks each one, schedules them back to back on a shared clock, and gives you a link that plays
          your channel live for anyone. Nothing is uploaded, and there&rsquo;s no account.
        </p>
      </header>
      <CreatorLoader />
    </div>
  );
}
