import { SITE } from "@/lib/site.js";

export default function robots() {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/embed", "/c$", "/c?"] }],
    sitemap: `${SITE.url}/sitemap.xml`,
  };
}
