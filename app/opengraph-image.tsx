import { FACTS, SHARED } from "@/components/landing/sample"
import { OG_IMAGE_SIZE } from "@/lib/seo/metadata"
import { ogImage } from "@/lib/seo/og-image"

export const size = OG_IMAGE_SIZE
export const contentType = "image/png"
export const alt = "A sentence for a job application, joined by a line to the fact behind it. A second sentence is crossed out."

export default function Image() {
  return ogImage({
    sentence: SHARED.sentence.text,
    fact: FACTS[SHARED.sentence.factId].text,
    crossedOut: true,
    second: SHARED.removed.text,
    reason: SHARED.removed.why,
    footer: "Say only what you did.",
  })
}
