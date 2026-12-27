import { loadVaultsForMetrics } from "@/lib/metrics/load"
import {
  MAX_RETURN_WINDOW_MS,
  MIN_RETURN_GAP_MS,
  accurateShare,
  computeLoopMetrics,
  headline,
  toCsv,
  withoutIdentity,
} from "@/lib/metrics/return-loop"
import { requireAdmin } from "@/lib/security/admin"
import { ONE_MINUTE_MS, withRateLimit } from "@/lib/security/guard"
import { privateJson } from "@/lib/session/session"
import { storageFailure } from "@/lib/vault/http"

/* Needs `Authorization: Bearer <ADMIN_TOKEN>`. What the answer may contain: see "Privacy" in lib/metrics/README.md. */

export const runtime = "nodejs"

export const GET = withRateLimit(handle, { route: "admin/metrics", max: 30, windowMs: ONE_MINUTE_MS })

async function handle(request: Request): Promise<Response> {
  const refused = await requireAdmin(request)
  if (refused) return refused

  let loaded: Awaited<ReturnType<typeof loadVaultsForMetrics>>
  try {
    loaded = await loadVaultsForMetrics()
  } catch (error) {
    return storageFailure(error)
  }

  const metrics = computeLoopMetrics(loaded.vaults, Date.now())
  const perUser = withoutIdentity(metrics.perUser)

  if (new URL(request.url).searchParams.get("format") === "csv") {
    return new Response(toCsv(perUser), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="return-loop.csv"',
        "Cache-Control": "no-store",
      },
    })
  }

  return privateJson({
    headline: headline(metrics),
    testedUsers: metrics.testedUsers,
    returners: metrics.returners,
    sameSittingSecond: metrics.sameSittingSecond,
    feedbackCount: metrics.feedbackCount,
    accurateCount: metrics.accurateCount,
    accurateShare: accurateShare(metrics),
    unreadableVaults: loaded.unreadable,
    definition: { minReturnGapMs: MIN_RETURN_GAP_MS, maxReturnWindowMs: MAX_RETURN_WINDOW_MS },
    perUser,
  })
}
