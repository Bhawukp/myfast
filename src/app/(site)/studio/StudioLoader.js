"use client";

import dynamic from "next/dynamic";
import styles from "./studio.module.css";

const Studio = dynamic(() => import("./Studio.js").then((m) => m.Studio), {
  ssr: false,
  loading: () => <div className={styles.boot} aria-busy="true" />,
});

export function StudioLoader() {
  return <Studio />;
}
