"use client";

import dynamic from "next/dynamic";
import styles from "./embed.module.css";

const EmbedPlayer = dynamic(() => import("./EmbedPlayer.js").then((m) => m.EmbedPlayer), { ssr: false, loading: () => <div className={styles.blank} /> });

export function EmbedLoader() {
  return <EmbedPlayer />;
}
