import type { MetadataRoute } from "next"
import { absoluteUrl, isPreview } from "@/lib/seo/site"

/**
 * This file is public, so it names only addresses that the site links to anyway.
 * It is a request to crawlers, not a lock. Every private page also says noindex and needs a session.
 */
// "/open" would also cover the preview image that chat apps and social sites fetch.
const ALLOWED = ["/", "/opengraph-image"]
const PRIVATE_PATHS = ["/api/", "/start", "/open", "/vault", "/jobs", "/pages", "/settings", "/tailor"]

export default function robots(): MetadataRoute.Robots {
  if (isPreview()) return { rules: { userAgent: "*", disallow: "/" } }
  return { rules: { userAgent: "*", allow: ALLOWED, disallow: PRIVATE_PATHS }, sitemap: absoluteUrl("/sitemap.xml") }
}
