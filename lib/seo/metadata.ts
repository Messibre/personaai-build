import type { Metadata } from "next"
import type { PUBLIC_PATHS } from "@/lib/site/paths"
import { absoluteUrl, isPreview, siteUrl } from "./site"

export type PublicPath = (typeof PUBLIC_PATHS)[number]

export const OG_IMAGE_SIZE = { width: 1200, height: 630 } as const

const OG_IMAGES: Partial<Record<PublicPath, { path: string; alt: string }>> = {
  "/job-match": { path: "/job-match/opengraph-image", alt: "A line from a job posting, joined to the repository that shows it. A second line has no evidence." },
}
const HOME_IMAGE = { path: "/opengraph-image", alt: "A sentence for a job application, joined by a line to the fact behind it. A second sentence is crossed out." }

interface PublicMetadataInput {
  path: PublicPath
  /** The whole title, as it should read in a search result. */
  title: string
  description: string
}

/** The only way a page becomes visible to search engines. The layout says noindex for all others. */
export function publicMetadata({ path, title, description }: PublicMetadataInput, env: Record<string, string | undefined> = process.env): Metadata {
  const url = absoluteUrl(path, env)
  const image = OG_IMAGES[path] ?? HOME_IMAGE
  const images = [{ url: absoluteUrl(image.path, env), alt: image.alt, ...OG_IMAGE_SIZE }]
  const open = !isPreview(env)
  return {
    metadataBase: new URL(siteUrl(env)),
    title: { absolute: title },
    description,
    alternates: { canonical: url },
    robots: { index: open, follow: open },
    openGraph: { type: "website", siteName: "PersonaAI", locale: "en_US", url, title, description, images },
    twitter: { card: "summary_large_image", title, description, images },
    ...(env.GOOGLE_SITE_VERIFICATION ? { verification: { google: env.GOOGLE_SITE_VERIFICATION } } : {}),
  }
}
