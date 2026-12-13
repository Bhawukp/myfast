import Image from "next/image";
import Link from "next/link";
import { channels } from "@/content/channels.js";
import { library, LICENCES, titleById } from "@/content/library.js";
import { stillFor } from "@/content/stills.js";
import { titleTint } from "@/lib/channels.js";
import { formatRuntime } from "@/lib/manifest.js";
import { CatalogueFilter } from "./CatalogueFilter.js";
import styles from "./library.module.css";

export const metadata = {
  title: "Library",
  description: "Every film on MyFAST, its licence, attribution and when it airs.",
};

const FEATURED_ID = "sintel";
const featured = titleById[FEATURED_ID];
const nowOn = (id) => channels.find((c) => c.playlist[0] === id) ?? null;
const featuredChannel = nowOn(FEATURED_ID) ?? channels.find((c) => c.playlist.includes(FEATURED_ID));
const ready = library.filter((t) => t.status === "ready");
const hoursReady = ready.reduce((sum, t) => sum + (t.runtimeSec ?? 0), 0) / 3600;
const airingOn = (id) => channels.filter((c) => c.playlist.includes(id));

export default function LibraryPage() {
  return (
    <div className={styles.page}>
      <h1 className="visually-hidden">Library</h1>

      <section className={styles.hero} data-tint={featuredChannel.tint} aria-labelledby="featured-title">
        <Image src={stillFor(`${FEATURED_ID}-hero`) ?? stillFor(FEATURED_ID)} alt="" fill preload placeholder="blur" sizes="100vw" className={styles.heroImg} />
        <div className={`shell ${styles.heroInner}`}>
          <p className={`label ${styles.heroKicker}`}>
            <span className={styles.tally} aria-hidden="true" />
            Featured · on {featuredChannel.number} {featuredChannel.name}
          </p>
          <h2 id="featured-title" className={`display ${styles.heroTitle}`}>
            {featured.title}
          </h2>
          <p className={styles.heroLogline}>{featured.logline}</p>
          <p className={`tabular ${styles.heroMeta}`}>
            {featured.year} · {formatRuntime(featured.runtimeSec)} · {featured.genres.join(" / ")} · {LICENCES[featured.licence].label}
          </p>
          <div className={styles.heroActions}>
            <Link href={`/?ch=${featuredChannel.id}`} className={styles.primary} data-nav>
              <svg width="14" height="14" viewBox="0 0 18 18" aria-hidden="true">
                <path d="M5 3.5v11l9-5.5-9-5.5Z" fill="currentColor" />
              </svg>
              Watch now
            </Link>
            <a href="#catalogue" className={styles.secondary} data-nav>
              Browse the library
            </a>
          </div>
        </div>
      </section>

      <section id="catalogue" className={`shell ${styles.section}`} aria-labelledby="catalogue-heading">
        <header className={styles.sectionHead}>
          <div>
            <p className="label">Library</p>
            <h2 id="catalogue-heading" className={`display ${styles.sectionTitle}`}>
              Open films, ready for air
            </h2>
            <p className={styles.lede}>Creative Commons cinema: free to stream, schedule and subtitle, with credit to the people who made it.</p>
          </div>
          <dl className={styles.stats}>
            <div>
              <dt className="label">Titles</dt>
              <dd className="tabular">{library.length}</dd>
            </div>
            <div>
              <dt className="label">Channels</dt>
              <dd className="tabular">{channels.length}</dd>
            </div>
            <div>
              <dt className="label">Hours on air</dt>
              <dd className="tabular">{hoursReady.toFixed(1)}</dd>
            </div>
          </dl>
        </header>

        <CatalogueFilter counts={{ all: library.length, ready: ready.length, soon: library.length - ready.length }}>
          <ul className={styles.grid}>
            {library.map((t) => (
              <Tile key={t.id} title={t} />
            ))}
          </ul>
        </CatalogueFilter>

        <details className={styles.credits}>
          <summary data-nav>
            <span className="label">Credits & licences</span>
          </summary>
          <ul>
            {library.map((t) => (
              <li key={t.id}>
                <span className={styles.creditTitle}>
                  {t.title} ({t.year})
                </span>{" "}
                {t.attribution}. Licensed under{" "}
                <a href={LICENCES[t.licence].url} rel="license noopener noreferrer" target="_blank">
                  {LICENCES[t.licence].label}
                </a>
                .{" "}
                <a href={t.sourceUrl} rel="noopener noreferrer" target="_blank">
                  Original
                </a>
              </li>
            ))}
          </ul>
          <p className={styles.note}>Streams in this preview come from public test CDNs (Mux and the Shaka Player demo assets).</p>
        </details>
      </section>
    </div>
  );
}

function Tile({ title }) {
  const on = airingOn(title.id);
  const still = stillFor(title.id);
  const live = title.status === "ready" && on.length > 0;
  const target = nowOn(title.id) ?? on[0];
  const action = live ? `${nowOn(title.id) ? "Watch now" : "Up next"} on ${target.number}` : null;
  const media = (
    <div className={styles.media}>
      {still ? (
        <Image src={still} alt="" fill sizes="(min-width: 1200px) 30vw, (min-width: 700px) 45vw, 100vw" placeholder="blur" className={styles.mediaImg} />
      ) : (
        <div className={styles.art} aria-hidden="true">
          <span className={styles.artTitle}>{title.title}</span>
        </div>
      )}
      <span className={styles.badge} data-status={title.status}>
        {live ? "On air" : "Coming soon"}
      </span>
      {live && (
        <span className={styles.play} aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 18 18">
            <path d="M5 3.5v11l9-5.5-9-5.5Z" fill="currentColor" />
          </svg>
          {action}
        </span>
      )}
    </div>
  );
  const body = (
    <div className={styles.body}>
      <h3 className={styles.tileTitle}>{title.title}</h3>
      <p className={styles.tileLogline}>{title.logline}</p>
      <p className={`tabular ${styles.tileMeta}`}>
        {[title.year, title.director, title.runtimeSec && formatRuntime(title.runtimeSec), LICENCES[title.licence].label].filter(Boolean).join(" · ")}
      </p>
      {on.length > 0 && (
        <p className={styles.airing}>
          {on.map((c) => (
            <span key={c.id} className={`tabular ${styles.chipSmall}`} data-tint={c.tint}>
              {c.number} {c.callSign}
            </span>
          ))}
        </p>
      )}
    </div>
  );

  return (
    <li className={styles.tile} data-status={title.status} data-tint={titleTint(title.id, channels)}>
      {live ? (
        <Link href={`/?ch=${target.id}`} className={styles.tileLink} data-nav aria-label={`${title.title}: ${action.toLowerCase()} ${target.name}`}>
          {media}
          {body}
        </Link>
      ) : (
        <div className={styles.tileStatic}>
          {media}
          {body}
        </div>
      )}
    </li>
  );
}
