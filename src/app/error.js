"use client";

import Link from "next/link";
import { BarsMark } from "@/components/BarsMark.js";

export default function RouteError({ reset }) {
  return (
    <main className="shell fallback">
      <BarsMark className="fallback-bars" stretch />
      <p className="label fallback-kicker">Technical difficulties</p>
      <h1 className="display fallback-title">We&rsquo;ll be right back</h1>
      <p className="fallback-text">Something went wrong while showing this page. Please try again.</p>
      <div className="fallback-actions">
        <button type="button" className="fallback-primary" onClick={() => reset()} data-nav>
          Try again
        </button>
        <Link href="/" className="fallback-secondary" data-nav>
          Back to live TV
        </Link>
      </div>
    </main>
  );
}
