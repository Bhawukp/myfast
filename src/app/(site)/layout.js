import Link from "next/link";
import { ServiceWorker } from "@/components/ServiceWorker.js";
import { SiteHeader } from "@/components/SiteHeader.js";
import { SITE } from "@/lib/site.js";

export default function SiteLayout({ children }) {
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <SiteHeader />
      <main id="main" className="site-main">
        {children}
      </main>
      <footer className="site-footer shell">
        <p>
          Every film on {SITE.name} is Creative Commons licensed. Credits are in the <Link href="/library">library</Link>. Channels you make stream
          straight from your own links; MyFAST never copies or hosts them.
        </p>
        <p className="label">
          Made by Bhawuk Pahuja · MIT · <Link href="/qoe">Stream quality</Link>
        </p>
      </footer>
      <ServiceWorker />
    </>
  );
}
