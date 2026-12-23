"use client";

import { useState } from "react";
import styles from "./library.module.css";

/** Filter chips over a server-rendered grid. Hiding is pure CSS on [data-filter], so the tiles never re-render. */
export function CatalogueFilter({ counts, children }) {
  const [filter, setFilter] = useState("all");
  const options = [
    ["all", "All", counts.all],
    ["ready", "On air", counts.ready],
    ["needs-packaging", "Coming soon", counts.soon],
  ];
  return (
    <div className={styles.catalogue} data-filter={filter}>
      <div className={styles.filters} role="group" aria-label="Filter titles">
        {options
          .filter(([value, , count]) => value === "all" || count > 0)
          .map(([value, text, count]) => (
            <button
              key={value}
              type="button"
              className={styles.chip}
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
              data-nav
            >
              {text}
              <span className="tabular">{count}</span>
            </button>
          ))}
      </div>
      {children}
    </div>
  );
}
