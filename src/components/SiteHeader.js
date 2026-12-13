import Link from "next/link";
import { BarsMark } from "@/components/BarsMark.js";
import { Clock } from "@/components/Clock.js";
import { NavLinks } from "@/components/NavLinks.js";
import styles from "./SiteHeader.module.css";

export function SiteHeader() {
  return (
    <header className={styles.header}>
      <div className={`shell ${styles.inner}`}>
        <Link href="/" className={styles.wordmark} aria-label="MyFAST home">
          <BarsMark className={styles.mark} />
          <span className={styles.name}>
            <span className={styles.my}>My</span>FAST
          </span>
        </Link>
        <NavLinks />
        <Clock className={styles.clock} />
      </div>
    </header>
  );
}
