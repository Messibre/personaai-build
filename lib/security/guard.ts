import { privateJson } from "@/lib/session/session"
import { checkBetaGate } from "./beta-gate"
import { clientHash } from "./client-address"
import { limitResponse, takeClientDay, takeLimit } from "./limits"

export type RouteHandler<Rest extends unknown[] = []> = (request: Request, ...rest: Rest) => Promise<Response>

export type GuardOptions = {
  route: string
  /** Requests for one client in one window. */
  max: number
  windowMs: number
  /** Costs money or makes something public: stops when the limits cannot be counted. */
  paid?: true
  /** Requests for one client in one day. For caps on the whole site, see takeDaily. */
  daily?: { name: string; max: number }[]
}

export const ONE_MINUTE_MS = 60_000

/** All requests that may use the AI count together, so one person cannot use up the day for everyone. */
export const AI_PER_CLIENT = { name: "ai", max: 100 }

/** Per-client limits only, no access code. Passes extra route arguments (such as params) through. */
export function withRateLimit<Rest extends unknown[]>(
  handler: RouteHandler<Rest>,
  { route, max, windowMs, paid, daily = [] }: GuardOptions,
): RouteHandler<Rest> {
  return async (request, ...rest) => {
    const result = await takeLimit({ name: route, subject: clientHash(request), max, windowSeconds: Math.ceil(windowMs / 1000), strict: paid })
    if (!result.ok) return limitResponse(result)
    for (const cap of daily) {
      const day = await takeClientDay(cap.name, request, cap.max, paid === true)
      if (!day.ok) return limitResponse(day)
    }
    return handler(request, ...rest)
  }
}

/** Access code first, then the per-client limits, then the handler. */
export function withGuards<Rest extends unknown[]>(handler: RouteHandler<Rest>, options: GuardOptions): RouteHandler<Rest> {
  const limited = withRateLimit(handler, options)
  return async (request, ...rest) => (await checkBetaGate(request)) ?? limited(request, ...rest)
}

/** Answers 404 (as if the route did not exist) unless the flag is on. Checked before any guard. */
export function whenEnabled(isEnabled: () => boolean, handler: RouteHandler): RouteHandler {
  return async (request) => (isEnabled() ? handler(request) : privateJson({ error: "Not found.", code: "not_found" }, { status: 404 }))
}
