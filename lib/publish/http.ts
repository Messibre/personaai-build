import { z, type ZodType } from "zod"
import { blockedReason } from "@/lib/applications/check-stamp"
import { renderPortfolio } from "@/lib/applications/render"
import { readJsonBody } from "@/lib/api/read-json"
import { getKV, StorageError } from "@/lib/kv"
import { publicOrigin, siteUrl } from "@/lib/seo/site"
import { checkBetaGate } from "@/lib/security/beta-gate"
import { publishingAllowed } from "@/lib/security/deployment"
import { privateJson, requireSession } from "@/lib/session/session"
import { withinDailyCap } from "./daily-cap"
import type { PublishDeps, Refusal } from "./service"
import { configFromEnv, openPublishedPage } from "./vercel"

const MAX_BODY_BYTES = 8_192

/** Strict on purpose: a draft, html, a text or a vault id in the body is refused, not ignored. */
export const publishRequestSchema = z
  .object({ applicationId: z.string().uuid(), applicationVersion: z.number().int().positive(), indexable: z.boolean(), confirmPublic: z.literal(true), buildId: z.string().regex(/^[a-f0-9]{16}$/) })
  .strict()
export const previewRequestSchema = z.object({ applicationId: z.string().uuid(), indexable: z.boolean().optional() }).strict()
export const adminPagesRequestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("take_down"), page: z.string().trim().min(1).max(300) }).strict(),
  z.object({ action: z.literal("allow"), page: z.string().regex(/^[a-f0-9]{24}$/) }).strict(),
  z.object({ action: z.enum(["pause", "resume"]) }).strict(),
])

/** Where the report form lives. Set by the environment, so a forged Host header cannot change it in production. */
function siteOrigin(request: Request | undefined): string {
  return publicOrigin() ?? (request ? new URL(request.url).origin : siteUrl())
}

export function publishDeps(request?: Request): PublishDeps {
  return {
    kv: getKV(),
    vercel: configFromEnv(),
    now: Date.now,
    wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    openPage: (host) => openPublishedPage(host),
    allowed: publishingAllowed,
    withinDailyCap,
    blockedReason,
    render: renderPortfolio,
    reportUrl: (pageId) => `${siteOrigin(request)}/report?page=${pageId}`,
  }
}

/** One place for storage and unknown errors. Only a code is logged. */
export async function answer(work: () => Promise<Response>): Promise<Response> {
  try {
    return await work()
  } catch (error) {
    if (error instanceof StorageError) {
      console.error(`[pages] storage failure code=${error.code}`)
      return privateJson({ error: "We cannot reach your saved work right now. Please try again.", code: "storage_down" }, { status: 503 })
    }
    console.error(`[pages] unexpected failure name=${error instanceof Error ? error.name : "unknown"}`)
    return privateJson({ error: "Something went wrong on our side. Please try again.", code: "unexpected" }, { status: 500 })
  }
}

/** Session first, then the beta access code, as the contract asks. */
export function withVault(request: Request, work: (vaultId: string) => Promise<Response>): Promise<Response> {
  return answer(async () => {
    const opened = await requireSession(request)
    if (!opened.ok) return opened.response
    return (await checkBetaGate(request)) ?? work(opened.session.vaultId)
  })
}

export async function readBody<T>(request: Request, schema: ZodType<T>): Promise<{ ok: true; data: T } | { ok: false; response: Response }> {
  const body = await readJsonBody(request, MAX_BODY_BYTES)
  if (!body.ok) return { ok: false, response: privateJson({ error: "This request could not be read.", code: "invalid_body" }, { status: body.response.status }) }
  const parsed = schema.safeParse(body.data)
  return parsed.success
    ? { ok: true, data: parsed.data }
    : { ok: false, response: privateJson({ error: "This request is not valid. Reload the page and try again.", code: "invalid_body" }, { status: 400 }) }
}

export function refusal({ status, code, error, page }: Refusal): Response {
  return privateJson({ error, code, ...(page ? { page } : {}) }, { status })
}
