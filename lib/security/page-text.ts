import { readLimitedText, safeFetch, type SafeFetchOptions } from "./safe-fetch"

const MAX_PAGE_BYTES = 1_000_000

export interface PageText {
  title: string
  description: string
  body: string
}

const ENTITIES: Record<string, string> = { "&nbsp;": " ", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&#x27;": "'", "&amp;": "&" }

function decode(text: string): string {
  return text.replace(/&(?:nbsp|lt|gt|quot|amp|#39|#x27);/gi, (entity) => ENTITIES[entity.toLowerCase()] ?? entity)
}

function clean(html: string): string {
  return decode(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim()
}

function withoutElements(html: string, names: readonly string[]): string {
  return names.reduce((rest, name) => rest.replace(new RegExp(`<${name}\\b[\\s\\S]*?</${name}\\s*>`, "gi"), " "), html)
}

function metaDescription(html: string): string {
  const tag = html.match(/<meta\b[^>]*\b(?:name|property)=["'](?:og:|twitter:)?description["'][^>]*>/i)?.[0] ?? ""
  return clean(tag.match(/\bcontent=["']([^"']*)["']/i)?.[1] ?? "")
}

export function extractPageText(html: string): PageText {
  const title = clean(html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] ?? "")
  const visible = withoutElements(html, ["script", "style", "noscript", "iframe", "nav", "header", "footer", "aside"])
  const main = visible.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] ?? visible.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)?.[1]
  const body = visible.match(/<body\b[^>]*>([\s\S]*)<\/body>/i)?.[1]
  return { title, description: metaDescription(html), body: clean(main ?? body ?? visible) }
}

export interface FetchPageOptions {
  /** Checked for the first address and again for every redirect. */
  isHostAllowed: (hostname: string) => boolean
  timeoutMs?: number
  fetchPage?: (url: string, options: SafeFetchOptions) => Promise<Response>
}

/** Reads the text of a page a user linked to. Returns null when the page cannot be read. */
export async function fetchPageText(url: string, options: FetchPageOptions): Promise<PageText | null> {
  const { isHostAllowed, timeoutMs = 8000, fetchPage = safeFetch } = options
  const response = await fetchPage(url, {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; PersonaAI/1.0)", Accept: "text/html,application/xhtml+xml" },
    timeoutMs,
    isHostAllowed,
  })
  if (!response.ok) return null
  return extractPageText(await readLimitedText(response, MAX_PAGE_BYTES))
}
