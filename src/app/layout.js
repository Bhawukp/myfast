import { Archivo, IBM_Plex_Mono } from "next/font/google";
import Link from "next/link";
import { preconnect } from "react-dom";
import { SiteHeader } from "@/components/SiteHeader.js";
import { SpatialNav } from "@/components/SpatialNav.js";
import { library } from "@/content/library.js";
import { BOOT_SCRIPT } from "@/lib/boot.js";
import { SITE } from "@/lib/site.js";
import "./globals.css";

const archivo = Archivo({ variable: "--font-archivo", subsets: ["latin"], axes: ["wdth"] });
const plexMono = IBM_Plex_Mono({ variable: "--font-plex-mono", subsets: ["latin"], weight: ["400", "500"] });

const streamOrigins = [...new Set(library.flatMap((t) => t.streams.map((s) => new URL(s.url).origin)))];

export const metadata = {
  title: { default: `${SITE.name}: free TV channels in your browser`, template: `%s · ${SITE.name}` },
  description: SITE.description,
  applicationName: SITE.name,
  appleWebApp: { capable: true, title: SITE.name, statusBarStyle: "black-translucent" },
};

export const viewport = {
  themeColor: "#0c0d0f",
  colorScheme: "dark",
  viewportFit: "cover",
};

export default function RootLayout({ children }) {
  for (const origin of streamOrigins) preconnect(origin, { crossOrigin: "anonymous" });

  return (
    <html lang="en" className={`${archivo.variable} ${plexMono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: BOOT_SCRIPT }} />
      </head>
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
        <SpatialNav />
      </body>
    </html>
  );
}
