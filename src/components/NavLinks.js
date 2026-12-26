"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./NavLinks.module.css";

const LINKS = [
  { href: "/", label: "Watch" },
  { href: "/guide", label: "Guide" },
  { href: "/library", label: "Library" },
  { href: "/ask", label: "Ask" },
  { href: "/create", label: "Create" },
  { href: "/ads", label: "Ad Lab" },
];

export function NavLinks() {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className={styles.nav}>
      {LINKS.map(({ href, label }) => {
        const active = href === "/" ? pathname === "/" || pathname === "/c" : pathname.startsWith(href);
        return (
          <Link key={href} href={href} className={styles.link} data-nav aria-current={active ? "page" : undefined}>
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
