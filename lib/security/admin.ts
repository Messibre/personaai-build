import { privateJson } from "@/lib/session/session"
import { safeEqual } from "./beta-gate"
import { tryCode } from "./limits"

/** Null when the request carries `Authorization: Bearer <ADMIN_TOKEN>`. Without ADMIN_TOKEN the admin routes are closed. */
export async function requireAdmin(request: Request): Promise<Response | null> {
  const expected = process.env.ADMIN_TOKEN
  if (!expected) return privateJson({ error: "The admin area is not set up.", code: "admin_off" }, { status: 503 })
  const provided = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1]
  if (provided) {
    const result = await tryCode("admin", request, safeEqual(provided, expected), provided)
    if (result === "right") return null
    if (result !== "wrong") return result
  }
  return privateJson({ error: "That admin token is not right.", code: "admin_token" }, { status: 401 })
}
