import { headers } from "next/headers"
import { jsonLdText } from "@/lib/seo/json-ld"

export async function JsonLd({ data }: { data: object }) {
  const nonce = (await headers()).get("x-nonce") ?? undefined
  // Browsers hide the nonce from scripts, so React would report a difference that is not there.
  return <script type="application/ld+json" nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: jsonLdText(data) }} />
}
