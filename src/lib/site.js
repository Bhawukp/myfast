/**
 * Public URL of the deployment, used for canonical links, the sitemap and share images.
 * Set NEXT_PUBLIC_SITE_URL in production; Vercel's production URL is used as a fallback.
 */
function siteUrl() {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL;
  if (explicit) return explicit.replace(/\/$/, "");
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (vercel) return `https://${vercel}`;
  return "http://localhost:3000";
}

export const SITE = {
  name: "MyFAST",
  url: siteUrl(),
  description: "Free 24/7 TV channels in your browser, built from open-licence films, with a live guide and channels you can make from your own videos.",
};
