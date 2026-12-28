import type { ZodType } from "zod"
import { readJsonBody } from "@/lib/api/read-json"
import { privateJson } from "@/lib/session/session"
import type { TailorError, TailorErrorCode } from "./pipeline"
import { MAX_BODY_BYTES } from "./requests"

export function errorResponse(status: number, error: string, code?: string): Response {
  return privateJson({ error, ...(code ? { code } : {}) }, { status })
}

const STATUS_BY_CODE: Record<TailorErrorCode, number> = {
  too_short: 400,
  too_long: 400,
  vault_empty: 400,
  invalid_picks: 400,
  analyze_failed: 502,
  rewrite_failed: 502,
  check_failed: 502,
  ai_down: 503,
  daily_limit: 429,
  limits_down: 503,
  too_many_requests: 429,
  unavailable: 503,
}

export function stageErrorResponse(error: TailorError): Response {
  return errorResponse(STATUS_BY_CODE[error.code], error.message, error.code)
}

/** Parses and validates a JSON body with a hard size cap. Returns a Response on any problem. */
export async function readValidatedBody<T>(request: Request, schema: ZodType<T>): Promise<T | Response> {
  const body = await readJsonBody(request, MAX_BODY_BYTES)
  if (!body.ok) return body.response
  const parsed = schema.safeParse(body.data)
  if (!parsed.success) return errorResponse(400, "The request is not valid. Check your choices and try again.", "invalid_body")
  return parsed.data
}
