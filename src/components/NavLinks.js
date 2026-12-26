"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import styles from "./NavLinks.module.css";

const Icon = ({ d }) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);

/** `tab`: also in the phone's bottom bar; everything else is under More there. */
const LINKS = [
  { href: "/", label: "Watch", tab: true, icon: "M4 5h16v11H4zM9 20h6M12 16v4" },
  { href: "/guide", label: "Guide", tab: true, icon: "M4 6h7M4 12h11M4 18h5M15 6h5M19 12h1M13 18h7" },
  { href: "/library", label: "Library", icon: "M5 4v16M10 4v16M15 4.5l4 15" },
  { href: "/ask", label: "Ask", tab: true, icon: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM20 20l-4-4M11 8v3l2 1.5" },
  { href: "/create", label: "Create", tab: true, icon: "M12 5v14M5 12h14" },
  { href: "/studio", label: "Studio", icon: "M4 7h16v10H4zM8 7v10M16 7v10M4 12h4M16 12h4" },
];
const MORE = [
  { href: "/livedub", label: "LiveDub extension", hint: "Subtitles on any website" },
  { href: "/ads", label: "Ad Lab", hint: "Three ways to deliver an ad" },
  { href: "/qoe", label: "Stream quality", hint: "How your streams really played" },
];
const HINTS = { "/library": "Every film and its credits", "/studio": "Add ads and subtitles to your video" };

const isActive = (href, pathname) => (href === "/" ? pathname === "/" || pathname === "/c" : pathname.startsWith(href));

export function NavLinks() {
  const pathname = usePathname();
  const menu = useRef(null);
  const moreActive = MORE.some((l) => isActive(l.href, pathname));
  // On phones, Library and Studio live under More too.
  const moreActiveOnPhone = moreActive || LINKS.some((l) => !l.tab && isActive(l.href, pathname));

  useEffect(() => {
    menu.current?.hidePopover?.();
  }, [pathname]);

  const menuItem = (l, className) => (
    <li key={l.href} className={className}>
      <Link href={l.href} className={styles.menuLink} data-nav aria-current={isActive(l.href, pathname) ? "page" : undefined}>
        <strong>{l.label}</strong>
        <span>{l.hint ?? HINTS[l.href]}</span>
      </Link>
    </li>
  );
  return (
    <nav aria-label="Main" className={styles.nav}>
      {LINKS.map((l) => (
        <Link key={l.href} href={l.href} className={styles.link} data-tab={l.tab || undefined} data-nav aria-current={isActive(l.href, pathname) ? "page" : undefined}>
          <span className={styles.icon}>
            <Icon d={l.icon} />
          </span>
          {l.label}
        </Link>
      ))}
      <button type="button" className={`${styles.link} ${styles.more}`} popoverTarget="nav-more" data-tab data-active={moreActive || undefined} data-active-phone={moreActiveOnPhone || undefined} data-nav>
        <span className={styles.icon}>
          <Icon d="M5 12h.01M12 12h.01M19 12h.01" />
        </span>
        More
        <svg className={styles.chevron} width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <path d="m2 3.5 3 3 3-3" />
        </svg>
      </button>
      <ul id="nav-more" ref={menu} popover="auto" className={styles.menu}>
        {LINKS.filter((l) => !l.tab).map((l) => menuItem(l, styles.phoneOnly))}
        {MORE.map((l) => menuItem(l))}
      </ul>
    </nav>
  );
}
