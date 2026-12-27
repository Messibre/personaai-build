import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { ImageResponse } from "next/og"
import { OG_IMAGE_SIZE } from "./metadata"

/** Hex copies of the paper theme in app/globals.css, because the image renderer cannot read CSS variables. */
const COLOUR = { paper: "#fdfcf7", ink: "#2b241c", quiet: "#6b6156", supported: "#1f6143", removed: "#b3261e" } as const

interface OgImageInput {
  sentence: string
  fact: string
  /** The second line. It is crossed out only when it is a sentence that was taken out. */
  second: string
  crossedOut: boolean
  reason: string
  footer: string
}

/** A supported sentence with a line to its fact, and one without support. Few words, so it reads at the size of a chat preview. */
export async function ogImage({ sentence, fact, second, crossedOut, reason, footer }: OgImageInput): Promise<ImageResponse> {
  const [text, label] = await Promise.all([
    readFile(join(process.cwd(), "lib/seo/fonts/literata-500.ttf")),
    readFile(join(process.cwd(), "lib/seo/fonts/schibsted-grotesk-500.ttf")),
  ])
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "56px 72px", background: COLOUR.paper, color: COLOUR.ink, fontFamily: "Text" }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start" }}>
          <div style={{ display: "flex", fontSize: 76, lineHeight: 1.1, letterSpacing: -2, paddingBottom: 12, borderBottom: `7px solid ${COLOUR.supported}` }}>{sentence}</div>
          <div style={{ display: "flex", marginLeft: 14 }}>
            <div style={{ width: 80, height: 66, borderLeft: `7px solid ${COLOUR.supported}`, borderBottom: `7px solid ${COLOUR.supported}`, borderBottomLeftRadius: 20 }} />
            <div style={{ display: "flex", fontSize: 42, lineHeight: 1.25, marginLeft: 24, marginTop: 34, maxWidth: 880 }}>{fact}</div>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center" }}>
          <div style={{ display: "flex", position: "relative", fontSize: 50, color: COLOUR.quiet }}>
            {second}
            {crossedOut && <div style={{ position: "absolute", left: 0, right: 0, top: 36, height: 5, background: COLOUR.removed }} />}
          </div>
          <div style={{ display: "flex", marginLeft: 32, fontFamily: "Label", fontSize: 34, color: COLOUR.removed }}>{reason}</div>
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", fontSize: 40, letterSpacing: -1 }}>
            <svg width="54" height="44" viewBox="0 0 24 20" fill="none" style={{ marginRight: 16 }}>
              <path d="M3 4h18" stroke={COLOUR.ink} strokeWidth="2.5" strokeLinecap="round" />
              <path d="M5 8v4.5a3 3 0 0 0 3 3h13" stroke={COLOUR.supported} strokeWidth="2.5" strokeLinecap="round" />
            </svg>
            PersonaAI
          </div>
          <div style={{ display: "flex", fontFamily: "Label", fontSize: 30, color: COLOUR.quiet }}>{footer}</div>
        </div>
      </div>
    ),
    {
      ...OG_IMAGE_SIZE,
      fonts: [
        { name: "Text", data: text, weight: 500 },
        { name: "Label", data: label, weight: 500 },
      ],
    },
  )
}
