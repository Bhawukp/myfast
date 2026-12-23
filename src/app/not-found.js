import Link from "next/link";
import { BarsMark } from "@/components/BarsMark.js";

export const metadata = { title: "No signal" };

export default function NotFound() {
  return (
    <main className="shell fallback">
      <BarsMark className="fallback-bars" stretch />
      <p className="label fallback-kicker">404 · No signal</p>
      <h1 className="display fallback-title">There&rsquo;s nothing on this channel</h1>
      <p className="fallback-text">The page you&rsquo;re looking for doesn&rsquo;t exist or has moved.</p>
      <div className="fallback-actions">
        <Link href="/" className="fallback-primary" data-nav>
          Back to live TV
        </Link>
        <Link href="/guide" className="fallback-secondary" data-nav>
          Open the guide
        </Link>
      </div>
    </main>
  );
}
