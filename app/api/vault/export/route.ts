import { pageUrl } from "@/lib/schemas/page"
import { ONE_MINUTE_MS, withRateLimit } from "@/lib/security/guard"
import { privateJson, type Session } from "@/lib/session/session"
import { readApplications, readPages } from "@/lib/vault/contents"
import { locked, withSession } from "@/lib/vault/http"
import { loadVault } from "@/lib/vault/repo"

export const runtime = "nodejs"

export const GET = withRateLimit(withSession(download), { route: "vault/export", max: 10, windowMs: ONE_MINUTE_MS })

/** Everything we keep for this person. The private link is not in it: we only have its hash. */
async function download(_request: Request, session: Session): Promise<Response> {
  const [stored, applications, pages] = await Promise.all([loadVault(session.vaultId), readApplications(session.vaultId), readPages(session.vaultId)])
  if (!stored) return locked()
  return privateJson(
    {
      exportedAt: new Date().toISOString(),
      vault: stored.vault,
      applications: applications.rows.map(({ vaultId: _vaultId, ...application }) => application),
      pages: pages.rows.map((page) => ({ jobTitle: page.jobTitle, company: page.company, url: pageUrl(page), status: page.status, createdAt: page.createdAt, updatedAt: page.updatedAt })),
      // Not zero means that something is missing from this file.
      unreadable: applications.unreadable + pages.unreadable,
    },
    { headers: { "Content-Disposition": 'attachment; filename="my-work.json"' } },
  )
}
