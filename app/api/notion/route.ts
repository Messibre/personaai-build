import { legacyEnabled } from "@/lib/security/deployment"
import { ONE_MINUTE_MS, whenEnabled, withGuards } from "@/lib/security/guard"
import { NextResponse } from "next/server"
import { fetchPageText } from "@/lib/security/page-text"
import { isRecord, readJsonBody } from "@/lib/api/read-json"

function isNotionHost(host: string): boolean {
  return host === "notion.so" || host.endsWith(".notion.so") || host === "notion.site" || host.endsWith(".notion.site")
}

/** Page text as short parts. A page that cannot be read gives none, so the next approach is tried. */
async function readPublicPage(url: string, maxSentences: number): Promise<string[]> {
  try {
    const page = await fetchPageText(url, { isHostAllowed: isNotionHost })
    if (!page) return []
    const sentences = page.body.split(/[.!?]+/).map((s) => s.trim()).filter((s) => s.length > 20)
    return [page.title, page.description, ...sentences.slice(0, maxSentences)].filter(Boolean)
  } catch (err) {
    console.warn("[notion] page skipped:", err instanceof Error ? err.name : "unknown")
    return []
  }
}

export function extractPageId(url: string): string | null {
  try {
    let raw = url.trim()
    if (!/^[a-z][a-z0-9+.-]*:/i.test(raw)) raw = "https://" + raw
    const parsed = new URL(raw)
    if (parsed.protocol !== "https:") return null
    const host = parsed.hostname.toLowerCase()
    if (!isNotionHost(host)) return null
    const pathParts = parsed.pathname.split("/").filter(Boolean)
    const lastPart = pathParts[pathParts.length - 1] || ""
    const match = lastPart.match(/([a-f0-9]{32})$/i) || lastPart.match(/([a-f0-9-]{36})$/i)
    if (match) return match[1].replace(/-/g, "")
    const dashMatch = lastPart.match(/-([a-f0-9]{32})$/i)
    if (dashMatch) return dashMatch[1]
    return null
  } catch {
    return null
  }
}

function formatPageId(raw: string): string {
  const clean = raw.replace(/-/g, "")
  if (clean.length !== 32) return clean
  return `${clean.slice(0, 8)}-${clean.slice(8, 12)}-${clean.slice(12, 16)}-${clean.slice(16, 20)}-${clean.slice(20)}`
}

export const POST = whenEnabled(legacyEnabled, withGuards(handlePost, { route: "notion", max: 5, windowMs: ONE_MINUTE_MS }))

async function handlePost(request: Request): Promise<Response> {
  try {
    const body = await readJsonBody(request)
    if (!body.ok) return body.response

    const url = isRecord(body.data) ? body.data.url : undefined

    if (!url || typeof url !== "string") {
      return NextResponse.json({ content: null, error: "URL is required" }, { status: 400 })
    }

    const pageId = extractPageId(url)
    if (!pageId) {
      return NextResponse.json(
        { content: null, error: "Could not parse a Notion page ID from this URL. Make sure you copied the full link." },
        { status: 400 }
      )
    }

    const formattedId = formatPageId(pageId)

    // Approach 1: Try the unofficial Notion API (notion.so/api/v3)
    let textParts: string[] = []

    try {
      const apiRes = await fetch("https://www.notion.so/api/v3/loadPageChunk", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json",
          "User-Agent": "Mozilla/5.0 (compatible; PersonaAI/1.0)",
        },
        body: JSON.stringify({
          pageId: formattedId,
          limit: 100,
          cursor: { stack: [] },
          chunkNumber: 0,
          verticalColumns: false,
        }),
        signal: AbortSignal.timeout(10000),
      })

      if (apiRes.ok) {
        const data = await apiRes.json()
        const blocks = data?.recordMap?.block || {}

        for (const [, block] of Object.entries(blocks)) {
          const value = (block as { value?: { properties?: { title?: unknown[][] } } })?.value
          if (!value) continue
          const props = value.properties
          if (props?.title && Array.isArray(props.title)) {
            const text = props.title
              .map((seg: unknown[]) => (typeof seg[0] === "string" ? seg[0] : ""))
              .join("")
              .trim()
            if (text) textParts.push(text)
          }
        }
      }
    } catch (err) {
      console.warn("[notion] api skipped:", err instanceof Error ? err.name : "unknown")
    }

    // Approach 2: the public page itself, then its notion.site address.
    if (textParts.length === 0) textParts = await readPublicPage(url, 30)
    if (textParts.length === 0) textParts = await readPublicPage(`https://${pageId}.notion.site`, 20)

    // Deduplicate and clean
    const uniqueParts = [...new Set(textParts)].filter(
      (t) => t.length > 5 && !t.includes("notion.so") && !t.includes("Notion") && !t.includes("Log in")
    )
    const content = uniqueParts.join("\n\n").trim()

    if (!content) {
      return NextResponse.json({
        content: null,
        error: "Could not extract content from this page. Make sure the page is published publicly (Share > Publish to web).",
      })
    }

    return NextResponse.json({
      content,
      title: uniqueParts[0]?.substring(0, 100) || "Notion Page",
    })
  } catch (err) {
    const traceId = crypto.randomUUID()
    console.error(`[notion] error [${traceId}]:`, err instanceof Error ? err.name : "unknown")
    return NextResponse.json(
      { error: "Something went wrong", traceId },
      { status: 500 }
    )
  }
}
