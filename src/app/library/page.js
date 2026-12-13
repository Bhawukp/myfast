import Link from "next/link";
import { channels } from "@/content/channels.js";
import { library, LICENCES } from "@/content/library.js";
import { formatRuntime } from "@/lib/manifest.js";
import styles from "./library.module.css";

export const metadata = {
  title: "Library",
  description: "Every film on MyFAST, its licence, attribution and packaging status.",
};

const ready = library.filter((t) => t.status === "ready");
const totalReadySec = ready.reduce((sum, t) => sum + (t.runtimeSec ?? 0), 0);
const airingOn = (id) => channels.filter((c) => c.playlist.includes(id));

export default function LibraryPage() {
  return (
    <div className={`shell ${styles.page}`}>
      <header className={styles.head}>
        <p className="label">Library</p>
        <h1 className={`display ${styles.title}`}>Open films, ready for air</h1>
        <p className={styles.lede}>
          Everything on MyFAST is licensed under Creative Commons, so it can be streamed, scheduled and subtitled freely, with credit to the people who
          made it.
        </p>
        <dl className={styles.stats}>
          <div>
            <dt className="label">Titles</dt>
            <dd className="tabular">{library.length}</dd>
          </div>
          <div>
            <dt className="label">On air</dt>
            <dd className="tabular">{ready.length}</dd>
          </div>
          <div>
            <dt className="label">Awaiting packaging</dt>
            <dd className="tabular">{library.length - ready.length}</dd>
          </div>
          <div>
            <dt className="label">Hours ready</dt>
            <dd className="tabular">{(totalReadySec / 3600).toFixed(1)}</dd>
          </div>
        </dl>
      </header>

      <table className={styles.table}>
        <caption className="visually-hidden">All titles with year, director, runtime, licence and status</caption>
        <thead>
          <tr>
            <th scope="col" className="label">
              Title
            </th>
            <th scope="col" className="label">
              Year
            </th>
            <th scope="col" className="label">
              Director
            </th>
            <th scope="col" className={`label ${styles.num}`}>
              Runtime
            </th>
            <th scope="col" className="label">
              Licence
            </th>
            <th scope="col" className="label">
              Status
            </th>
          </tr>
        </thead>
        <tbody>
          {library.map((t) => {
            const on = airingOn(t.id);
            return (
              <tr key={t.id}>
                <th scope="row" className={styles.titleCell}>
                  <div className={styles.titleStack}>
                  <span className={styles.name}>{t.title}</span>
                  <span className={styles.logline}>{t.logline}</span>
                  {on.length > 0 && (
                    <span className={styles.airing}>
                      {on.map((c) => (
                        <span key={c.id} className={`tabular ${styles.chip}`} data-tint={c.tint}>
                          {c.number} {c.callSign}
                        </span>
                      ))}
                    </span>
                  )}
                  </div>
                </th>
                <td className="tabular" data-label="Year">
                  {t.year}
                </td>
                <td data-label="Director">{t.director}</td>
                <td className={`tabular ${styles.num}`} data-label="Runtime">
                  {formatRuntime(t.runtimeSec)}
                </td>
                <td data-label="Licence">
                  <a href={LICENCES[t.licence].url} rel="license noopener noreferrer" target="_blank">
                    {LICENCES[t.licence].label}
                  </a>
                </td>
                <td data-label="Status">
                  <span className={styles.status} data-status={t.status}>
                    {t.status === "ready" ? "On air" : "Packaging"}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <section className={styles.credits} aria-labelledby="credits-heading">
        <h2 id="credits-heading" className="label">
          Credits
        </h2>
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
        <p className={styles.note}>
          Streams in this preview are served from public test CDNs (Mux, Akamai and Shaka Player demo assets). <Link href="/">Back to watching</Link>
        </p>
      </section>
    </div>
  );
}
