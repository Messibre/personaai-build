import { createHash } from "node:crypto"
import { scanHtml, UnreadableHtmlError, type ScannedHtml } from "./html-scan"

export const MAX_HTML_BYTES = 900_000

const REFUSED_TAGS = new Set(["form", "input", "textarea", "select", "iframe", "frame", "frameset", "object", "embed", "applet", "portal", "base", "xmp", "noembed", "noframes", "plaintext"])
const SCRIPT_URL = /^(?:(?:javascript|vbscript):|data:text\/html)/i

export type GuardResult = { ok: true; scanned: ScannedHtml; headers: { key: string; value: string }[] } | { ok: false; problem: string }

/** Names the first thing that must never be on a public page, or null. The text is a code for logs, not for users. */
function findProblem(scanned: ScannedHtml): string | null {
  for (const tag of scanned.tags) {
    if (REFUSED_TAGS.has(tag.name)) return `tag_${tag.name}`
    for (const { name, value } of tag.attributes) {
      if (name.startsWith("on")) return "inline_handler"
      if (name === "srcdoc") return "srcdoc"
      if (tag.name === "script" && (name === "src" || name.endsWith("href"))) return "script_src"
      if (tag.name === "meta" && name === "http-equiv" && value.trim().toLowerCase() === "refresh") return "meta_refresh"
      // Browsers ignore spaces and control characters inside the scheme.
      if (SCRIPT_URL.test(value.replace(/[^!-\uffff]+/g, ""))) return "script_url"
    }
  }
  return null
}

function securityHeaders(scanned: ScannedHtml, indexable: boolean): { key: string; value: string }[] {
  const hashes = scanned.scripts
    .filter((script) => script.type !== "application/ld+json")
    .map((script) => `'sha256-${createHash("sha256").update(script.body).digest("base64")}'`)
  const policy = [
    "default-src 'none'",
    `script-src ${hashes.length ? [...new Set(hashes)].join(" ") : "'none'"}`,
    "style-src 'unsafe-inline' https://fonts.googleapis.com",
    "font-src https://fonts.gstatic.com",
    "img-src 'self' data: https://avatars.githubusercontent.com",
    "connect-src 'none'",
    "form-action 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "object-src 'none'",
  ].join("; ")
  return [
    { key: "Content-Security-Policy", value: policy },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
    { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
    ...(indexable ? [] : [{ key: "X-Robots-Tag", value: "noindex, nofollow" }]),
  ]
}

/** The last check before a page goes online. It looks at the finished HTML, whatever made it. */
export function guardHtml(html: string, indexable: boolean): GuardResult {
  if (Buffer.byteLength(html, "utf8") > MAX_HTML_BYTES) return { ok: false, problem: "too_large" }
  let scanned: ScannedHtml
  try {
    scanned = scanHtml(html)
  } catch (error) {
    if (!(error instanceof UnreadableHtmlError)) throw error
    return { ok: false, problem: "unreadable" }
  }
  const problem = findProblem(scanned)
  return problem ? { ok: false, problem } : { ok: true, scanned, headers: securityHeaders(scanned, indexable) }
}

export function deploymentConfig(headers: { key: string; value: string }[]): string {
  return JSON.stringify({ cleanUrls: true, trailingSlash: false, headers: [{ source: "/(.*)", headers }] })
}

export const BUILD_META = "personaai-build"

/** Which version an opened address shows. User text is escaped, so it can never look like this tag. */
export function readBuildId(html: string): string | null {
  return /<meta\s+name="personaai-build"\s+content="([a-f0-9]{8,64})"\s*\/?>/i.exec(html)?.[1] ?? null
}
