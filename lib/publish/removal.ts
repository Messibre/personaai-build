import { keys, sha256, StorageError } from "@/lib/kv"
import { pageUrl, type PageRecord } from "@/lib/schemas/page"
import { loadVault, type StoredVault } from "@/lib/vault/repo"
import { readBuildId } from "./html-guard"
import { logCode, NOT_FOUND, pickHost, refuse, type PageResult, type PublishDeps } from "./service"
import { blockedVaultKey, changePage, createPage, DELETED_VAULT, everyPage, forgetPage, isPageId, lockPage, nameSlug, olderPageId, pagesOfVault, readPage, stillOnlineKey, toPageView } from "./store"
import { deleteProject, getDeployment, getProject, PublishError, searchProjects, type VercelProject } from "./vercel"

const GONE_TRIES = 4
const GONE_WAIT_MS = 1_500
const LOCK_TRIES = 10

const REMOVE_FAILED = "We could not confirm that this page is gone. It may still be online. Please try again in a few minutes."

/** True only when a visitor would no longer get the page. No answer is not proof. */
async function isGone(host: string, older: boolean, deps: PublishDeps): Promise<boolean> {
  for (let attempt = 0; attempt < GONE_TRIES; attempt += 1) {
    if (attempt > 0) await deps.wait(GONE_WAIT_MS)
    const opened = await deps.openPage(host)
    if (opened.status === 404 || opened.status === 410) return true
    // Someone else may have taken the free address already. Their page does not carry our mark.
    if (opened.status === 200 && !older && readBuildId(opened.html) === null) return true
  }
  return false
}

/** Deletes the Vercel project and checks the address. Never throws for a Vercel problem. */
async function takeOffline(page: PageRecord, deps: PublishDeps): Promise<{ gone: boolean; host?: string }> {
  let host = page.host
  if (!deps.vercel) return { gone: false, host }
  try {
    // A page removed while it was still being built has no known address yet.
    if (!host && page.deploymentId) host = (await getDeployment(page.deploymentId, deps.vercel)).hosts[0]
    await deleteProject(page.projectName, deps.vercel)
  } catch (error) {
    if (!(error instanceof PublishError)) throw error
    logCode(error)
    return { gone: false, host }
  }
  return { gone: host ? await isGone(host, !page.applicationId, deps) : true, host }
}

export async function unpublishPage(input: { vaultId: string; pageId: string }, deps: PublishDeps): Promise<PageResult> {
  const { kv } = deps
  if ((await readPage(input.pageId, kv))?.vaultId !== input.vaultId) return NOT_FOUND
  const release = await lockPage(input.pageId, kv, deps.wait, LOCK_TRIES)
  if (!release) return refuse(409, "in_progress", "This page is being changed right now. Wait a moment and try again.")
  try {
    const page = await readPage(input.pageId, kv)
    if (!page) return NOT_FOUND
    if (page.status === "removed" || page.status === "taken_down") return { ok: true, page: toPageView(page) }
    const { gone, host } = await takeOffline(page, deps)
    const saved = await changePage(page.id, kv, (current) =>
      current.status === "taken_down"
        ? null
        : { ...current, host, status: gone ? "removed" : "remove_failed", deploymentId: undefined, updatedAt: new Date(deps.now()).toISOString() },
    )
    const view = toPageView(saved ?? (await readPage(page.id, kv)) ?? page)
    return gone ? { ok: true, page: view } : { ...refuse(502, "remove_failed", REMOVE_FAILED), page: view }
  } finally {
    await release()
  }
}

export interface RemovedPage {
  url: string
  jobTitle: string
  removed: boolean
}

/** Keeps only what the owner needs: the project, its address and the state. */
async function keepForOwner(page: PageRecord, host: string | undefined, deps: PublishDeps, status: PageRecord["status"] = "remove_failed"): Promise<void> {
  await changePage(page.id, deps.kv, ({ id, version, projectName, createdAt }) => ({
    id, version, projectName, createdAt, host,
    vaultId: DELETED_VAULT, jobTitle: "", status, indexable: false, updatedAt: new Date(deps.now()).toISOString(),
  }))
  await deps.kv.removeFromSet(keys.pages(page.vaultId), page.id)
}

/**
 * For vault deletion. Call it BEFORE the vault is removed: older pages are found through the vault.
 * A page that could not be removed stays on the owner's list, without a link to the vault.
 */
export async function removePagesForVault(vaultId: string, deps: PublishDeps): Promise<RemovedPage[]> {
  const { kv } = deps
  const older = await findOlderPages(vaultId, deps)
  const results: RemovedPage[] = []
  for (const listed of await pagesOfVault(vaultId, kv)) {
    // If a publish is still running after the wait, it finds its page gone and cleans up after itself.
    const release = await lockPage(listed.id, kv, deps.wait, LOCK_TRIES)
    try {
      const page = await readPage(listed.id, kv)
      if (!page) continue
      const stillOnline = (await kv.get(stillOnlineKey(page.id))) !== null
      if (page.status === "removed" || (page.status === "taken_down" && !stillOnline)) {
        await forgetPage(page, kv)
        continue
      }
      const { gone, host } = await takeOffline(page, deps)
      if (gone) await forgetPage(page, kv)
      else await keepForOwner(page, host, deps)
      await kv.del(stillOnlineKey(page.id))
      results.push({ url: pageUrl({ host }) ?? "", jobTitle: page.jobTitle, removed: gone })
    } finally {
      await release?.()
    }
  }
  await kv.del(blockedVaultKey(vaultId))
  if (older === "unknown") results.push({ url: "", jobTitle: OLDER_PAGE_TITLE, removed: false })
  return results
}

/** The address of a page that nobody opened since it was published. */
async function findHost(page: PageRecord, deps: PublishDeps): Promise<string | undefined> {
  if (page.host || !deps.vercel) return page.host
  try {
    const hosts = page.deploymentId ? (await getDeployment(page.deploymentId, deps.vercel)).hosts : []
    return pickHost(page.projectName, hosts.length ? hosts : ((await getProject(page.projectName, deps.vercel))?.production?.hosts ?? []))
  } catch (error) {
    if (!(error instanceof PublishError)) throw error
    logCode(error)
    return undefined
  }
}

/** For vault deletion when the user wants the pages to stay online. Nothing leads from them to the person any more. */
export async function leavePagesOnline(vaultId: string, deps: PublishDeps): Promise<RemovedPage[]> {
  const older = await findOlderPages(vaultId, deps)
  const results: RemovedPage[] = []
  for (const listed of await pagesOfVault(vaultId, deps.kv)) {
    const release = await lockPage(listed.id, deps.kv, deps.wait, LOCK_TRIES)
    try {
      const page = await readPage(listed.id, deps.kv)
      if (!page) continue
      if (page.status === "removed") {
        await forgetPage(page, deps.kv)
        continue
      }
      let host = await findHost(page, deps)
      if (page.status === "taken_down" || host) {
        await keepForOwner(page, host, deps, page.status)
        if (page.status !== "taken_down") results.push({ url: pageUrl({ host }) ?? "", jobTitle: page.jobTitle, removed: false })
        continue
      }
      // Without an address nobody could ever find or remove it, so it does not stay.
      const offline = await takeOffline(page, deps)
      host = offline.host
      if (offline.gone) await forgetPage(page, deps.kv)
      else await keepForOwner(page, host, deps)
      results.push({ url: pageUrl({ host }) ?? "", jobTitle: page.jobTitle, removed: offline.gone })
    } finally {
      await release?.()
    }
  }
  await deps.kv.del(blockedVaultKey(vaultId))
  if (older === "unknown") results.push({ url: "", jobTitle: OLDER_PAGE_TITLE, removed: false })
  return results
}

/* ---------- pages made before each job had its own ---------- */

export const OLDER_PAGE_TITLE = "Older shared page"
const OLDER_CHECK_SECONDS = 24 * 60 * 60

/**
 * Before this version a vault had one page for all its jobs, named portfolio-<name>-<hash of the old id>.
 * The name part changed when the person changed their name, so there can be more than one.
 * "unknown" means Vercel could not be asked, which is not the same as "there is none".
 */
export async function findOlderPages(vaultId: string, deps: PublishDeps): Promise<"done" | "unknown"> {
  const { kv, vercel } = deps
  let stored: StoredVault | null
  try {
    stored = await loadVault(vaultId, kv)
  } catch (error) {
    // A vault that cannot be read can still be deleted. Say that we do not know, not that there is no page.
    if (error instanceof StorageError && error.code === "corrupt") return "unknown"
    throw error
  }
  const hash = stored?.meta.legacyHash
  if (!stored || !hash || !/^[a-f0-9]{8}$/.test(hash)) return "done"
  const checked = keys.flag(`older-pages-checked:${sha256(vaultId).slice(0, 24)}`)
  if ((await kv.get(checked)) !== null) return "done"
  if (!vercel) return "unknown"

  const found = new Map<string, VercelProject>()
  let complete = true
  const lookUp = async (work: () => Promise<VercelProject[]>) => {
    try {
      for (const project of await work()) {
        if (project.name.startsWith("portfolio-") && project.name.endsWith(`-${hash}`)) found.set(project.name, project)
      }
    } catch (error) {
      if (!(error instanceof PublishError)) throw error
      logCode(error)
      complete = false
    }
  }
  await lookUp(async () => {
    const project = await getProject(`portfolio-${nameSlug(stored.vault.person.name)}-${hash}`, vercel)
    return project ? [project] : []
  })
  await lookUp(() => searchProjects(hash, vercel))

  for (const summary of found.values()) {
    const id = olderPageId(summary.name)
    if (await readPage(id, kv)) continue
    try {
      // A search result may leave out the addresses, so ask for the project itself.
      const project = summary.production?.hosts.length ? summary : await getProject(summary.name, vercel)
      const host = pickHost(summary.name, project?.production?.hosts ?? [])
      const online = host !== undefined && (await deps.openPage(host)).status === 200
      const at = new Date(deps.now()).toISOString()
      await createPage(
        { id, vaultId, projectName: summary.name, host, jobTitle: OLDER_PAGE_TITLE, status: online ? "live" : "unverified", indexable: true, createdAt: at, updatedAt: at },
        kv,
      )
    } catch (error) {
      if (!(error instanceof PublishError)) throw error
      logCode(error)
      complete = false
    }
  }
  if (!complete) return "unknown"
  await kv.set(checked, "1", { ttlSeconds: OLDER_CHECK_SECONDS })
  return "done"
}

/* ---------- for the site owner ---------- */

function hostFrom(value: string): string | null {
  const address = value.includes("://") ? value : `https://${value}`
  return URL.canParse(address) ? new URL(address).hostname : null
}

/** Also handles an older page nobody has opened a vault for, as long as Vercel says the address is that project's. */
async function takeDownUnknown(host: string, deps: PublishDeps): Promise<PageResult | { ok: true; page: null }> {
  const name = host.replace(/\.vercel\.app$/, "")
  if (!deps.vercel || !/^portfolio-[a-z0-9-]+$/.test(name)) return NOT_FOUND
  try {
    const project = await getProject(name, deps.vercel)
    if (!project?.production?.hosts.includes(host)) return NOT_FOUND
    await deleteProject(name, deps.vercel)
  } catch (error) {
    if (!(error instanceof PublishError)) throw error
    logCode(error)
    return refuse(502, "remove_failed", REMOVE_FAILED)
  }
  return (await isGone(host, true, deps)) ? { ok: true, page: null } : refuse(502, "remove_failed", REMOVE_FAILED)
}

/** `target` is a page id or an address. The page never comes back, and its owner cannot publish until `allowPublishing`. */
export async function takeDownPage(target: string, deps: PublishDeps): Promise<PageResult | { ok: true; page: null }> {
  const { kv } = deps
  const host = hostFrom(target)
  const page = isPageId(target) ? await readPage(target, kv) : ((await everyPage(kv)).find((item) => item.host !== undefined && item.host === host) ?? null)
  if (!page) return isPageId(target) || !host ? NOT_FOUND : takeDownUnknown(host, deps)

  // The state goes first. A publish that is running right now sees it and removes its own work.
  const at = new Date(deps.now()).toISOString()
  await kv.set(stillOnlineKey(page.id), "1")
  if (page.vaultId !== DELETED_VAULT) await kv.set(blockedVaultKey(page.vaultId), "1")
  await changePage(page.id, kv, (current) => ({ ...current, status: "taken_down", updatedAt: at }))
  const release = await lockPage(page.id, kv, deps.wait, LOCK_TRIES)
  try {
    const { gone, host: seen } = await takeOffline(page, deps)
    if (gone) await kv.del(stillOnlineKey(page.id))
    const saved = await changePage(page.id, kv, (current) => ({ ...current, host: seen, deploymentId: undefined }))
    if (gone && saved?.vaultId === DELETED_VAULT) await forgetPage(saved, kv)
    const view = toPageView(saved ?? page)
    return gone ? { ok: true, page: view } : { ...refuse(502, "remove_failed", REMOVE_FAILED), page: view }
  } finally {
    await release?.()
  }
}

export async function allowPublishing(pageId: string, deps: PublishDeps): Promise<PageResult> {
  const page = await readPage(pageId, deps.kv)
  if (!page) return NOT_FOUND
  await deps.kv.del(blockedVaultKey(page.vaultId))
  return { ok: true, page: toPageView(page) }
}

export async function adminPages(deps: PublishDeps) {
  const pages = await everyPage(deps.kv)
  const [flags, blocked] = await Promise.all([deps.kv.mget(pages.map((page) => stillOnlineKey(page.id))), deps.kv.mget(pages.map((page) => blockedVaultKey(page.vaultId)))])
  return pages.map((page, index) => ({
    ...toPageView(page),
    /** The owner needs it to finish a removal by hand in the Vercel dashboard. */
    projectName: page.projectName,
    vaultDeleted: page.vaultId === DELETED_VAULT,
    stillOnline: flags[index] !== null || page.status === "remove_failed",
    publishingBlocked: page.status === "taken_down" && blocked[index] !== null,
  }))
}
