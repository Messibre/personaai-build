import { createHash, timingSafeEqual } from "node:crypto"
import { getKV, keys, sha256, StorageError, type KV } from "@/lib/kv"
import { buildTemplateData } from "@/lib/rewrite/to-template"
import type { ApplicationRecord } from "@/lib/schemas/application"
import { sentencePath } from "@/lib/schemas/tailor"
import { clientKey } from "@/lib/security/rate-limit"
import { selectedVault } from "@/lib/tailor/selected-vault"
import { buildPortfolioHtml, e } from "@/lib/templates"
import type { Vault } from "@/lib/schemas/vault"
import type { StoredVault } from "@/lib/vault/repo"

/*
 * Stand-ins for code other agents own. Everything the merge has to swap is in this one file.
 * Each stand-in is at least as strict as the real thing: when unsure, it says no.
 */

type Env = Record<string, string | undefined>
export type BlockedReason = null | "not_checked" | "facts_changed" | "check_expired"

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`
  if (value && typeof value === "object") {
    const entries = Object.entries(value).filter(([, item]) => item !== undefined)
    return `{${entries.sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`).join(",")}}`
  }
  return JSON.stringify(value) ?? "null"
}

export function draftHash(draft: ApplicationRecord["draft"]): string {
  return sha256(canonical(draft))
}

// lead: swap after merging hardening/applications (lib/applications/check-stamp.ts)
export function blockedReason(record: ApplicationRecord, stored: StoredVault, now: number): BlockedReason {
  const { check, draft } = record
  const sentences = [
    ...draft.about.map((sentence, index) => ({ sentence, path: sentencePath("about", index) })),
    ...draft.projects.flatMap((project) => project.sentences.map((sentence, index) => ({ sentence, path: sentencePath("projects", index, project.projectId) }))),
    ...draft.resumeBullets.map((sentence, index) => ({ sentence, path: sentencePath("resumeBullets", index) })),
    ...draft.note.map((sentence, index) => ({ sentence, path: sentencePath("note", index) })),
  ]
  const paths = [...(draft.tagline.trim() ? [sentencePath("tagline")] : []), ...sentences.map((item) => item.path)]
  const states = Object.values(check.states)
  if (check.draftHash !== draftHash(draft)) return "not_checked"
  if (states.includes("not_checked") || paths.some((path) => !Object.hasOwn(check.states, path))) return "not_checked"
  if (sentences.some(({ sentence }) => sentence.factIds.length === 0 || sentence.factIds.some((id) => !Object.hasOwn(check.facts, id)))) return "not_checked"
  if (!(Date.parse(check.expiresAt) > now)) return "check_expired"
  const facts = new Map([...stored.vault.projects, ...stored.vault.experience].flatMap((item) => item.facts).map((fact) => [fact.id, fact]))
  for (const [id, hash] of Object.entries(check.facts)) {
    const fact = facts.get(id)
    if (!fact?.confirmed || sha256(fact.text) !== hash) return "facts_changed"
  }
  return null
}

export interface RenderOptions {
  buildId: string
  pageId: string
  indexable: boolean
  reportUrl: string
}

// lead: swap after merging hardening/applications (renderPortfolio)
export function renderPortfolio(record: ApplicationRecord, vault: Vault, options: RenderOptions): string {
  const html = buildPortfolioHtml(
    buildTemplateData({
      vault: selectedVault(vault, record.selection),
      draft: record.draft,
      picks: record.picks,
      config: {
        template: record.template,
        colorScheme: record.colorScheme,
        sections: ["about", "skills", "projects", "experience", "education", "github-stats", "contact"],
        socialLinks: {},
      },
    }),
  )
  return html
    .replace(/<meta name="robots"[^>]*>/, () => `<meta name="robots" content="${options.indexable ? "index, follow" : "noindex, nofollow"}">\n<meta name="personaai-build" content="${e(options.buildId)}">`)
    .replace("</body>", () => `<p><a href="${e(options.reportUrl)}" rel="nofollow">Report this page</a></p>\n</body>`)
}

// lead: swap after merging hardening/access (lib/security/limits.ts). Throws when storage is down, so callers must refuse.
export async function withinDailyCap(name: string, subject: string, max: number, kv: KV, now: number): Promise<boolean> {
  const day = new Date(now).toISOString().slice(0, 10)
  return (await kv.increment(keys.limit(name, sha256(subject), day), 2 * 24 * 60 * 60)) <= max
}

// lead: swap after merging hardening/access (lib/security/limits.ts). Any value we do not know stops publishing.
export function publishingAllowed(env: Env = process.env): boolean {
  const value = env.PUBLISHING_ENABLED?.trim().toLowerCase()
  return !value || value === "true"
}

const MAX_WRONG_TOKENS = 10
const WRONG_TOKEN_SECONDS = 15 * 60

// lead: swap after merging hardening/access (lib/security/admin.ts)
export async function requireAdmin(request: Request): Promise<Response | null> {
  const refuse = (status: number, code: string, error: string) => Response.json({ error, code }, { status, headers: { "Cache-Control": "no-store" } })
  const expected = process.env.ADMIN_TOKEN
  if (!expected) return refuse(503, "admin_off", "The admin tools are not set up.")
  const digest = (value: string) => createHash("sha256").update(value).digest()
  const given = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1]
  try {
    const kv = getKV()
    const window = String(Math.floor(Date.now() / (WRONG_TOKEN_SECONDS * 1000)))
    const key = keys.limit("admin-wrong", clientKey(request, "admin"), window)
    // The right token is refused too once the limit is reached, so guessing gives no signal.
    if (Number((await kv.get(key)) ?? 0) >= MAX_WRONG_TOKENS) return refuse(429, "too_many_requests", "Too many wrong tokens. Please wait 15 minutes.")
    if (given && timingSafeEqual(digest(given), digest(expected))) return null
    await kv.increment(key, WRONG_TOKEN_SECONDS)
  } catch (error) {
    if (!(error instanceof StorageError)) throw error
    return refuse(503, "limits_down", "The admin tools cannot be reached right now. Please try again.")
  }
  return refuse(401, "unauthorized", "The admin token is not right.")
}
