import Image from "next/image";
import Link from "next/link";
import shot from "@/assets/livedub-extension.png";
import styles from "./livedub.module.css";

export const metadata = {
  title: "LiveDub browser extension",
  description: "Subtitles in your language, or a spoken dub, for videos on any website. The AI runs on your own computer; no sound or text is uploaded.",
};

const DOWNLOAD = "https://github.com/Bhawukp/myfast/releases/latest/download/livedub-extension.zip";
const STEPS = [
  ["Download and unzip", "Put the folder somewhere it can stay. The browser loads the extension from there."],
  ["Open the extensions page", "Type chrome://extensions in the address bar (edge://extensions in Edge) and switch on Developer mode."],
  ["Load it", "Choose “Load unpacked” and pick the unzipped folder. Pin LiveDub so its icon stays in the toolbar."],
  ["Use it", "Play a video, click the LiveDub icon and turn it on. Or press Alt+Shift+L."],
];

export default function LiveDubPage() {
  return (
    <div className={`shell ${styles.page}`}>
      <header className={styles.hero}>
        <div className={styles.copy}>
          <h1 className={`display ${styles.title}`}>Subtitles for any video on the web</h1>
          <p className={styles.lede}>
            LiveDub is a free browser extension. It listens to the video you&rsquo;re watching and writes subtitles in your
            language, or speaks them. The AI runs on your own computer, so nothing you watch is sent anywhere.
          </p>
          <div className={styles.actions}>
            <a href={DOWNLOAD} className={styles.primary} data-nav>
              Download for Chrome and Edge
            </a>
            <span>7 MB · Chrome, Edge or Brave on a computer, version 116 or newer</span>
          </div>
        </div>
        <figure className={styles.shot}>
          <Image src={shot} alt="A film playing on a web page with LiveDub's Spanish subtitle over the picture" placeholder="blur" sizes="(min-width: 1000px) 640px, 100vw" preload />
          <figcaption>Real output on Tears of Steel, (CC) Blender Foundation, CC BY 3.0</figcaption>
        </figure>
      </header>

      <section aria-labelledby="install" className={styles.section}>
        <h2 id="install" className={`display ${styles.sub}`}>
          Install it in a minute
        </h2>
        <ol className={styles.steps}>
          {STEPS.map(([title, text]) => (
            <li key={title}>
              <h3>{title}</h3>
              <p>{text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="know" className={styles.section}>
        <h2 id="know" className={`display ${styles.sub}`}>
          Good to know
        </h2>
        <dl className={styles.facts}>
          <div>
            <dt>Languages</dt>
            <dd>It understands English speech. Subtitles come in English, Hindi, Spanish, French and German, plus Bengali, Tamil, Marathi, Japanese and Portuguese where Chrome has its own translator.</dd>
          </div>
          <div>
            <dt>Timing</dt>
            <dd>Subtitles follow speech by about two to four seconds, because LiveDub has to hear a line before it can write it. A computer without a graphics chip will lag further.</dd>
          </div>
          <div>
            <dt>First use</dt>
            <dd>It downloads a speech model once (40 to 80 MB) and a translation model for your language, then keeps them.</dd>
          </div>
          <div>
            <dt>What it can&rsquo;t do</dt>
            <dd>Copy-protected services such as Netflix and Prime Video block their sound by design. It isn&rsquo;t available for Firefox or phones.</dd>
          </div>
        </dl>
        <p className={styles.also}>
          On MyFAST&rsquo;s own channels, LiveDub is already in the player and keeps in step with the picture. <Link href="/?livedub=1">Try it there</Link>, or put
          subtitles into your own video in <Link href="/studio">Creator Studio</Link>.
        </p>
      </section>
    </div>
  );
}
