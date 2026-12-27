import { privateJson } from "@/lib/session/session"
import { safeEqual } from "./beta-gate"
import { countWrongTry, wrongTriesResponse } from "./limits"

/** Null when the request carries `Authorization: Bearer <ADMIN_TOKEN>`. Without ADMIN_TOKEN the admin routes are closed. */
export async function requireAdmin(request: Request): Promise<Response | null> {
  const expected = process.env.ADMIN_TOKEN
  if (!expected) return privateJson({ error: "The admin area is not set up.", code: "admin_off" }, { status: 503 })
  const locked = await wrongTriesResponse("admin", request)
  if (locked) return locked
  const provided = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1]
  if (provided && safeEqual(provided, expected)) return null
  if (provided) await countWrongTry("admin", request)
  return privateJson({ error: "That admin token is not right.", code: "admin_token" }, { status: 401 })
}
