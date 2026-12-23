"use client";

import dynamic from "next/dynamic";
import styles from "./create.module.css";

/** The editor restores drafts from localStorage, so it renders on the client only. */
const Creator = dynamic(() => import("./Creator.js").then((m) => m.Creator), {
  ssr: false,
  loading: () => <div className={styles.loading} aria-busy="true" />,
});

export function CreatorLoader() {
  return <Creator />;
}
