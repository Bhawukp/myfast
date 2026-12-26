import { SITE } from "@/lib/site.js";

export default function sitemap() {
  return ["", "/guide", "/library", "/create", "/ads", "/ask", "/qoe", "/studio", "/livedub"].map((path) => ({
    url: `${SITE.url}${path}`,
    changeFrequency: path === "/guide" ? "hourly" : "weekly",
    priority: path === "" ? 1 : 0.7,
  }));
}
