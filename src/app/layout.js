import Link from "next/link";
import { Archivo, IBM_Plex_Mono } from "next/font/google";
import { SiteHeader } from "@/components/SiteHeader.js";
import { SITE } from "@/lib/site.js";
import "./globals.css";

const archivo = Archivo({ variable: "--font-archivo", subsets: ["latin"], axes: ["wdth"] });
const plexMono = IBM_Plex_Mono({ variable: "--font-plex-mono", subsets: ["latin"], weight: ["400", "500"] });

export const metadata = {
  title: { default: `${SITE.name}: free TV channels in your browser`, template: `%s · ${SITE.name}` },
  description: SITE.description,
};

export const viewport = {
  themeColor: "#0c0d0f",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${archivo.variable} ${plexMono.variable}`}>
      <body>
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <SiteHeader />
        <main id="main" className="site-main">
          {children}
        </main>
        <footer className="site-footer shell">
          <p>
            Every film on {SITE.name} is Creative Commons licensed. Credits are in the <Link href="/library">library</Link>.
          </p>
          <p className="label">Made by Bhawuk Pahuja · MIT</p>
        </footer>
      </body>
    </html>
  );
}
