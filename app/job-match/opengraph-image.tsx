import { OG_IMAGE_SIZE } from "@/lib/seo/metadata"
import { ogImage } from "@/lib/seo/og-image"

export const size = OG_IMAGE_SIZE
export const contentType = "image/png"
export const alt = "A requirement from a job posting, joined by a line to the repository that shows it. A second requirement has no evidence."

export default function Image() {
  return ogImage({
    sentence: "The job asks for React.",
    fact: "canvas-flow: built with WebGL and React",
    crossedOut: false,
    second: "It asks for Playwright.",
    reason: "Nothing found.",
    footer: "Quick fit check",
  })
}
