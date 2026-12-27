/*
 * A small HTML reader for one job: decide if a page is safe to put online. It follows the browser
 * rules that matter here (quotes, comments, raw text) and throws on anything it cannot read for sure,
 * because a page we do not understand must not be published.
 */

const SPACE = "[\\t\\n\\f\\r ]"
const NOT_NAME = "[^\\t\\n\\f\\r />=]"
const ATTRIBUTE = new RegExp(`[\\t\\n\\f\\r /]*(=?${NOT_NAME}+|=)(?:${SPACE}*=${SPACE}*(?:"([^"]*)"|'([^']*)'|([^\\t\\n\\f\\r >]*)))?`, "y")
const TAG_END = /[\t\n\f\r /]*>/y
const TAG_NAME = /[a-z][^\t\n\f\r />]*/iy
const RAW_TEXT = new Set(["script", "style", "title", "textarea", "noscript", "iframe"])
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", colon: ":", tab: "\t", newline: "\n", nbsp: " ", lpar: "(", rpar: ")" }

export interface HtmlTag {
  name: string
  attributes: { name: string; value: string }[]
}

export interface ScannedHtml {
  tags: HtmlTag[]
  scripts: { type: string; body: string }[]
  /** Everything a reader or a search engine can read: text, the title, descriptions and structured data. */
  text: string
}

export class UnreadableHtmlError extends Error {
  constructor() {
    super("The page could not be read.")
    this.name = "UnreadableHtmlError"
  }
}

export function decodeEntities(value: string): string {
  return value.replace(/&(?:#x([0-9a-f]+)|#([0-9]+)|([a-z]+));?/gi, (whole, hex?: string, decimal?: string, name?: string) => {
    if (name) return ENTITIES[name.toLowerCase()] ?? whole
    const code = hex ? parseInt(hex, 16) : parseInt(decimal ?? "", 10)
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ""
  })
}

export function attribute(tag: HtmlTag, name: string): string | undefined {
  return tag.attributes.find((item) => item.name === name)?.value
}

export function scanHtml(source: string): ScannedHtml {
  if (source.includes("\0")) throw new UnreadableHtmlError()
  // Browsers do this before they hash an inline script, so the hash must be made from the same text.
  const html = source.replace(/\r\n?/g, "\n")
  const result: ScannedHtml = { tags: [], scripts: [], text: "" }
  const text: string[] = []
  /** Inside svg and math, title and style are normal elements and their content is read as tags. */
  let foreign = 0
  let at = 0

  const skipPast = (end: RegExp, from: number) => {
    end.lastIndex = from
    const match = end.exec(html)
    if (!match) throw new UnreadableHtmlError()
    return match.index + match[0].length
  }

  while (at < html.length) {
    const open = html.indexOf("<", at)
    if (open === -1) break
    text.push(decodeEntities(html.slice(at, open)))

    if (html.startsWith("<!--", open)) {
      at = skipPast(/--!?>/g, open + 2)
      continue
    }
    const closing = html[open + 1] === "/"
    TAG_NAME.lastIndex = open + (closing ? 2 : 1)
    const name = TAG_NAME.exec(html)?.[0].toLowerCase()
    if (!name) {
      if (closing || html[open + 1] === "!" || html[open + 1] === "?") at = skipPast(/>/g, open + 1)
      else {
        text.push("<")
        at = open + 1
      }
      continue
    }

    const tag: HtmlTag = { name, attributes: [] }
    let cursor = TAG_NAME.lastIndex
    for (;;) {
      TAG_END.lastIndex = cursor
      if (TAG_END.test(html)) break
      ATTRIBUTE.lastIndex = cursor
      const match = ATTRIBUTE.exec(html)
      if (!match || /^["']/.test(match[4] ?? "")) throw new UnreadableHtmlError()
      tag.attributes.push({ name: match[1].toLowerCase(), value: decodeEntities(match[2] ?? match[3] ?? match[4] ?? "") })
      cursor = ATTRIBUTE.lastIndex
    }
    at = TAG_END.lastIndex
    const selfClosed = html[at - 2] === "/"
    const isForeignRoot = name === "svg" || name === "math"
    if (closing) {
      if (isForeignRoot && foreign > 0) foreign -= 1
      continue
    }
    if (isForeignRoot && !selfClosed) foreign += 1
    result.tags.push(tag)
    if (name === "meta") text.push(attribute(tag, "content") ?? "")

    if (!RAW_TEXT.has(name) || (foreign > 0 && name !== "script")) continue
    const end = new RegExp(`</${name}(?=[\\t\\n\\f\\r />])`, "gi")
    end.lastIndex = at
    const match = end.exec(html)
    if (!match) throw new UnreadableHtmlError()
    const body = html.slice(at, match.index)
    if (name === "script") {
      // After "<!--" a browser may look for the end of the script somewhere else than we do.
      if (body.includes("<!--") || foreign > 0) throw new UnreadableHtmlError()
      const type = (attribute(tag, "type") ?? "").trim().toLowerCase()
      result.scripts.push({ type, body })
      if (type === "application/ld+json") text.push(body)
    } else if (name === "title") text.push(decodeEntities(body))
    else if (name === "noscript") {
      // Text for a browser with scripts on, tags for one with scripts off. Both readings must be safe.
      const inside = scanHtml(body)
      result.tags.push(...inside.tags)
      result.scripts.push(...inside.scripts)
      text.push(inside.text)
    }
    at = match.index
  }
  text.push(decodeEntities(html.slice(at)))
  result.text = text.join(" ").replace(/\s+/g, " ")
  return result
}
