import { publishDeps, refusal, withVault } from "@/lib/publish/http"
import { unpublishPage } from "@/lib/publish/removal"
import { getPage, type PageResult } from "@/lib/publish/service"
import { ONE_MINUTE_MS, withRateLimit } from "@/lib/security/guard"
import { privateJson } from "@/lib/session/session"

export const runtime = "nodejs"
export const maxDuration = 60

type Context = { params: Promise<{ id: string }> }

const reply = (result: PageResult) => (result.ok ? privateJson({ page: result.page }) : refusal(result))

function read(request: Request, { params }: Context): Promise<Response> {
  return withVault(request, async (vaultId) => reply(await getPage(vaultId, (await params).id, publishDeps(request))))
}

function remove(request: Request, { params }: Context): Promise<Response> {
  return withVault(request, async (vaultId) => reply(await unpublishPage({ vaultId, pageId: (await params).id }, publishDeps(request))))
}

export const GET = withRateLimit(read, { route: "pages/status", max: 60, windowMs: ONE_MINUTE_MS })
export const DELETE = withRateLimit(remove, { route: "pages/remove", max: 10, windowMs: ONE_MINUTE_MS })
