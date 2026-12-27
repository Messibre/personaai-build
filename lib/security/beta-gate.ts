import { createHash, timingSafeEqual } from "node:crypto"
import { privateJson } from "@/lib/session/session"
import { BETA_CODE_HEADER } from "./beta-code"
import { isProduction } from "./deployment"
import { countWrongTry, wrongTriesResponse } from "./limits"

export { BETA_CODE_HEADER } from "./beta-code"

/** Constant-time string comparison. Both sides are hashed first so the buffers always have equal length. */
export function safeEqual(a: string, b: string): boolean {
  const left = createHash("sha256").update(a).digest()
  const right = createHash("sha256").update(b).digest()
  return timingSafeEqual(left, right)
}

/**
 * Null when the request may go on. Without BETA_ACCESS_CODE the gate is open on a local machine and closed in
 * production, so a forgotten variable cannot open the site. OPEN_ACCESS=true opens it on purpose.
 * A missing and a wrong code get the same answer.
 */
export async function checkBetaGate(request: Request): Promise<Response | null> {
  const expected = process.env.BETA_ACCESS_CODE
  if (!expected) {
    if (!isProduction() || process.env.OPEN_ACCESS === "true") return null
    return privateJson({ error: "This is not open yet. Please try again later.", code: "access_not_set" }, { status: 503 })
  }
  const provided = request.headers.get(BETA_CODE_HEADER)
  if (provided) {
    const locked = await wrongTriesResponse("code", request)
    if (locked) return locked
    if (safeEqual(provided, expected)) return null
    await countWrongTry("code", request)
  }
  return privateJson({ error: "Enter the access code to continue.", code: "access_code" }, { status: 401 })
}
