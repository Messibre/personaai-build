import type { MetadataRoute } from "next"
import { absoluteUrl, isPreview } from "@/lib/seo/site"
import { PUBLIC_PATHS } from "@/lib/site/paths"

export default function sitemap(): MetadataRoute.Sitemap {
  return isPreview() ? [] : PUBLIC_PATHS.map((path) => ({ url: absoluteUrl(path) }))
}
