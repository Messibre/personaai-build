import type { BlockedReason } from "@/lib/applications/check-stamp"
import type { PortfolioExtras } from "@/lib/applications/render"
import { getApplication } from "@/lib/applications/store"
import { sha256, StorageError, type KV } from "@/lib/kv"
import type { ApplicationRecord } from "@/lib/schemas/application"
import type { PageRecord, PageView } from "@/lib/schemas/page"
import { dailyMax } from "@/lib/security/limits"
import { loadVault, type StoredVault } from "@/lib/vault/repo"
import { deploymentConfig, guardHtml, readBuildId } from "./html-guard"
import type { ScannedHtml } from "./html-scan"
import { publicInfoOf, type PublicInfo } from "./public-info"
import { blockedVaultKey, changePage, createPage, DELETED_VAULT, forgetPage, isPaused, LOCK_SECONDS, lockPage, newProjectName, pageIdFor, pagesOfVault, readPage, stillOnlineKey, toPageView } from "./store"
import { createDeployment, deleteProject, ensureProject, getDeployment, getProject, PublishError, type OpenedPage, type VercelConfig } from "./vercel"

export const DAILY_LIMITS = { vault: 5, client: 10 } as const
/** How long an address may keep showing something else before we say so. */
export const VERIFY_LIMIT_MS = 60_000
const OPEN_TRIES = 3
const OPEN_WAIT_MS = 1_000

/** Everything outside this module, so tests can run it with fakes and a fixed clock. */
export interface PublishDeps {
  kv: KV
  /** Null when this deployment has no Vercel token. Pages can still be listed. */
  vercel: VercelConfig | null
  now: () => number
  wait: (ms: number) => Promise<void>
  openPage: (host: string) => Promise<OpenedPage>
  /** The environment switch. The stored switch is read from kv. */
  allowed: () => boolean
  withinDailyCap: (name: string, subject: string, max: number, kv: KV, now: number) => Promise<boolean>
  blockedReason: (record: ApplicationRecord, vault: StoredVault["vault"], now: Date) => BlockedReason
  render: (record: ApplicationRecord, vault: StoredVault["vault"], options: Required<PortfolioExtras>) => string
  reportUrl: (pageId: string) => string
}

export type Refusal = { ok: false; status: number; code: string; error: string; page?: PageView }
export type PageResult = { ok: true; page: PageView } | Refusal

export const refuse = (status: number, code: string, error: string): Refusal => ({ ok: false, status, code, error })
export const NOT_FOUND = refuse(404, "not_found", "This page could not be found.")
const PUBLISHING_OFF = refuse(503, "publishing_off", "Publishing is switched off right now. Pages that are online stay online.")
const TAKEN_DOWN = refuse(403, "taken_down", "The page for this job was taken down by the site owner. It cannot be published again.")

const VAULT_BLOCKED = refuse(403, "publishing_blocked", "The site owner took one of your pages down, so you cannot publish right now. Please contact the site owner.")
const PAGE_REMOVED = refuse(409, "page_removed", "This page was removed while it was being published.")
const PREVIEW_CHANGED = refuse(409, "preview_changed", "What becomes public changed since you looked at it. Please look at it again before you publish.")

const BLOCKED: Record<Exclude<BlockedReason, null>, string> = {
  not_checked: "Some sentences were not checked against your facts yet. Check the job again before you publish.",
  facts_changed: "Your facts changed after this text was checked. Check the job again before you publish.",
  name_not_confirmed: "You have not confirmed your name yet. Confirm it in My work before you publish.",
  check_expired: "The last check is too old. Check the job again before you publish.",
}

export function logCode(error: PublishError): void {
  console.error(`[publish] provider failure code=${error.code}`)
}

interface Prepared {
  ok: true
  record: ApplicationRecord
  stored: StoredVault
  pageId: string
  buildId: string
  html: string
  vercelJson: string
  scanned: ScannedHtml
}

/** Builds the page from stored data only. The preview and the real page come from here, so they are the same. */
async function prepare(vaultId: string, applicationId: string, options: { version?: number; indexable: boolean }, deps: PublishDeps): Promise<Prepared | Refusal> {
  const [record, stored] = await Promise.all([getApplication(vaultId, applicationId, deps.kv), loadVault(vaultId, deps.kv)])
  if (!record || !stored) return refuse(404, "not_found", "This job could not be found.")
  if (options.version !== undefined && record.version !== options.version) {
    return refuse(409, "version_conflict", "This job changed in another tab. Reload it and look at the page again before you publish.")
  }
  const reason = deps.blockedReason(record, stored.vault, new Date(deps.now()))
  if (reason) return refuse(409, reason, BLOCKED[reason])

  const pageId = pageIdFor(vaultId, applicationId)
  const { indexable } = options
  const render = (buildId: string) => deps.render(record, stored.vault, { buildId, pageId, indexable, reportUrl: deps.reportUrl(pageId) })
  const unsafe = (problem: string) => {
    console.error(`[publish] page refused code=${problem}`)
    return problem === "too_large"
      ? refuse(413, "too_large", "This page is too large to publish. Choose fewer projects.")
      : refuse(422, "unsafe_page", "This page has something in it that we do not put online. Try another template.")
  }

  // The id is a hash of the page itself, so it is made from a first copy without the id.
  const first = guardHtml(render("0".repeat(16)), indexable)
  if (!first.ok) return unsafe(first.problem)
  const buildId = sha256(`${render("0".repeat(16))}\n${deploymentConfig(first.headers)}`).slice(0, 16)
  const html = render(buildId)
  const guarded = guardHtml(html, indexable)
  if (!guarded.ok) return unsafe(guarded.problem)
  // Without its id we could never tell which version an address shows.
  if (readBuildId(html) !== buildId) return unsafe("no_build_id")
  return { ok: true, record, stored, pageId, buildId, html, vercelJson: deploymentConfig(guarded.headers), scanned: guarded.scanned }
}

export async function previewPage(
  input: { vaultId: string; applicationId: string; indexable?: boolean },
  deps: PublishDeps,
): Promise<{ ok: true; html: string; buildId: string; publicInfo: PublicInfo } | Refusal> {
  const page = await readPage(pageIdFor(input.vaultId, input.applicationId), deps.kv)
  if (page?.status === "taken_down") return TAKEN_DOWN
  const indexable = input.indexable ?? page?.indexable ?? false
  const prepared = await prepare(input.vaultId, input.applicationId, { indexable }, deps)
  if (!prepared.ok) return prepared
  const publicInfo = publicInfoOf(prepared.scanned, prepared.record, prepared.stored.vault, {
    address: page ? (toPageView(page).url ?? null) : null,
    indexable,
    ownSite: deps.reportUrl(prepared.pageId),
  })
  return { ok: true, html: prepared.html, buildId: prepared.buildId, publicInfo }
}

export interface PublishInput {
  vaultId: string
  applicationId: string
  applicationVersion: number
  indexable: boolean
  confirmPublic: true
  /** The page the user looked at. The route always sends it, so only what was seen can go online. */
  buildId?: string
  /** Who is asking, as a hashed address. Only used for the daily limit. */
  client: string
}

const isActive = (page: PageRecord | null) => page !== null && ["building", "live", "unverified"].includes(page.status)

export async function publishPage(input: PublishInput, deps: PublishDeps): Promise<PageResult> {
  const { kv, vercel } = deps
  if (!deps.allowed() || !vercel || (await isPaused(kv))) return PUBLISHING_OFF
  const prepared = await prepare(input.vaultId, input.applicationId, { version: input.applicationVersion, indexable: input.indexable }, deps)
  if (!prepared.ok) return prepared
  const { pageId, buildId } = prepared
  if ((await readPage(pageId, kv))?.status === "taken_down") return TAKEN_DOWN
  if ((await kv.get(blockedVaultKey(input.vaultId))) !== null) return VAULT_BLOCKED
  if (input.buildId !== undefined && input.buildId !== buildId) return PREVIEW_CHANGED

  const release = await lockPage(pageId, kv, deps.wait)
  if (!release) return joinRunning(pageId, buildId, deps)
  try {
    const page = await readPage(pageId, kv)
    if (page?.status === "taken_down") return TAKEN_DOWN
    if (page && isActive(page) && page.buildId === buildId && page.deploymentId) {
      const checked = await refresh(page, deps)
      if (checked && isActive(checked)) {
        const saved = await changePage(pageId, kv, (current) => (current.buildId === buildId ? { ...current, applicationVersion: input.applicationVersion } : null))
        return { ok: true, page: toPageView(saved ?? checked) }
      }
    }
    return await deploy(prepared, input, page, vercel, deps)
  } finally {
    await release()
  }
}

/** A double click: the first request does the work and the second gets the same page. */
async function joinRunning(pageId: string, buildId: string, deps: PublishDeps): Promise<PageResult> {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const page = await readPage(pageId, deps.kv)
    if (page && isActive(page) && page.buildId === buildId) return { ok: true, page: toPageView(page) }
    await deps.wait(300)
  }
  return refuse(409, "in_progress", "This page is being changed right now. Wait a moment and try again.")
}

async function overDailyLimit(input: PublishInput, deps: PublishDeps): Promise<Refusal | null> {
  const rules = [
    { name: "publish-vault", subject: input.vaultId, max: DAILY_LIMITS.vault, error: `You can publish ${DAILY_LIMITS.vault} times a day. Please try again tomorrow.` },
    { name: "publish-client", subject: input.client, max: DAILY_LIMITS.client, error: "The daily publishing limit for your connection was reached. Please try again tomorrow." },
    { name: "publish-all", subject: "all", max: dailyMax("publish"), error: "Too many pages were published today. Please try again tomorrow." },
  ]
  try {
    for (const rule of rules) {
      if (!(await deps.withinDailyCap(rule.name, rule.subject, rule.max, deps.kv, deps.now()))) return refuse(429, "daily_limit", rule.error)
    }
    return null
  } catch (error) {
    if (!(error instanceof StorageError)) throw error
    return refuse(503, "limits_down", "Publishing is not possible right now. Nothing was changed. Please try again.")
  }
}

async function deploy(prepared: Prepared, input: PublishInput, page: PageRecord | null, vercel: VercelConfig, deps: PublishDeps): Promise<PageResult> {
  const { kv } = deps
  const { record, stored, pageId, buildId } = prepared
  const limited = await overDailyLimit(input, deps)
  if (limited) return limited

  const at = new Date(deps.now()).toISOString()
  const fields = {
    jobTitle: record.job.title,
    company: record.company,
    status: "building" as const,
    deploymentId: undefined,
    buildId,
    applicationVersion: input.applicationVersion,
    indexable: input.indexable,
    updatedAt: at,
  }
  if (!page) {
    await createPage({ id: pageId, vaultId: input.vaultId, applicationId: input.applicationId, projectName: newProjectName(stored.vault.person.name), createdAt: at, ...fields }, kv)
  }
  const started = await changePage(pageId, kv, (current) => (current.status === "taken_down" ? null : { ...current, ...fields }))
  if (!started) return (await readPage(pageId, kv)) ? TAKEN_DOWN : PAGE_REMOVED
  if (!(await loadVault(input.vaultId, kv))) {
    await forgetPage(started, kv)
    return PAGE_REMOVED
  }

  let deploymentId: string
  try {
    await ensureProject(started.projectName, vercel)
    deploymentId = (await createDeployment(started.projectName, prepared.html, prepared.vercelJson, vercel)).id
  } catch (error) {
    if (!(error instanceof PublishError)) throw error
    logCode(error)
    const found = await afterError(started.projectName, page?.deploymentId, error, vercel)
    if (typeof found === "object") deploymentId = found.deploymentId
    else {
      const failed = await changePage(pageId, kv, (current) => (current.buildId === buildId && current.status === "building" ? { ...current, status: found } : null))
      if (failed && !(await loadVault(input.vaultId, kv))) await cleanUp(failed, vercel, kv)
      return { ...refuse(502, "publish_failed", "The page could not be put online. Please try again."), ...(failed ? { page: toPageView(failed) } : {}) }
    }
  }

  // The page may have been removed or taken down, or the vault deleted, while Vercel was working.
  const vaultStillThere = await loadVault(input.vaultId, kv)
  const saved = vaultStillThere
    ? await changePage(pageId, kv, (current) => (current.vaultId === input.vaultId && current.status === "building" && current.buildId === buildId ? { ...current, deploymentId } : null))
    : null
  if (saved) return { ok: true, page: toPageView(saved) }
  await cleanUp(started, vercel, kv)
  return PAGE_REMOVED
}

/** Vercel did not confirm the new version. It may still have made it, and then the page is public. */
async function afterError(projectName: string, before: string | undefined, error: PublishError, vercel: VercelConfig): Promise<{ deploymentId: string } | "failed" | "unverified"> {
  try {
    const deploymentId = (await getProject(projectName, vercel))?.production?.deploymentId
    if (deploymentId && deploymentId !== before) return { deploymentId }
  } catch (lookupError) {
    if (!(lookupError instanceof PublishError)) throw lookupError
  }
  return error.code === "no_answer" ? "unverified" : "failed"
}

/** Takes away what a publish made for a page that is not wanted any more. */
async function cleanUp(page: PageRecord, vercel: VercelConfig, kv: KV): Promise<void> {
  try {
    await deleteProject(page.projectName, vercel)
    const left = await readPage(page.id, kv)
    if (left && (left.vaultId === DELETED_VAULT || !(await loadVault(left.vaultId, kv)))) await forgetPage(left, kv)
  } catch (error) {
    if (!(error instanceof PublishError)) throw error
    logCode(error)
    // Keep it where the owner can see it. A page nobody knows about is the worst outcome.
    const left = await readPage(page.id, kv)
    if (left?.status === "taken_down") await kv.set(stillOnlineKey(page.id), "1")
    else if (left) await changePage(page.id, kv, (current) => ({ ...current, status: "remove_failed" }))
    else {
      const { id, projectName, createdAt, updatedAt } = page
      await createPage({ id, projectName, createdAt, updatedAt, vaultId: DELETED_VAULT, jobTitle: "", status: "remove_failed", indexable: false }, kv)
    }
  }
}

async function addressShows(host: string, matches: (opened: OpenedPage) => boolean, deps: PublishDeps, tries = OPEN_TRIES): Promise<boolean> {
  for (let attempt = 0; attempt < tries; attempt += 1) {
    if (attempt > 0) await deps.wait(OPEN_WAIT_MS)
    if (matches(await deps.openPage(host))) return true
  }
  return false
}

/** The short address when it is ours, otherwise the shortest one we have. */
export function pickHost(projectName: string, ours: string[]): string | undefined {
  const short = `${projectName}.vercel.app`
  return ours.includes(short) ? short : [...ours].sort((a, b) => a.length - b.length || a.localeCompare(b))[0]
}

/** The address Vercel really gave this deployment. `<name>.vercel.app` can belong to a stranger, so it is never assumed. */
async function hostOf(page: PageRecord, deploymentId: string, hosts: string[], vercel: VercelConfig): Promise<string | undefined> {
  let ours = hosts
  if (ours.length === 0) {
    const production = (await getProject(page.projectName, vercel))?.production
    ours = production?.deploymentId === deploymentId ? production.hosts : []
  }
  if (page.host && ours.includes(page.host)) return page.host
  return pickHost(page.projectName, ours)
}

type Seen = Pick<PageRecord, "status" | "host"> & { deploymentId?: string }

/** What is true now. Only this function sets "live", and only after it opened the address and saw the version. */
async function observe(page: PageRecord, deps: PublishDeps): Promise<Seen> {
  const { host, deploymentId, buildId } = page
  const age = deps.now() - Date.parse(page.updatedAt)
  if (!page.applicationId) {
    const online = host !== undefined && (await addressShows(host, (opened) => opened.status === 200, deps))
    return { status: online ? "live" : "unverified", host }
  }
  const showsBuild = (opened: OpenedPage) => opened.status === 200 && readBuildId(opened.html) === buildId
  if (!deploymentId) {
    // The request that started this build never heard from Vercel. It may still be online.
    if (age <= LOCK_SECONDS * 1000) return { status: page.status, host }
    const production = deps.vercel ? (await getProject(page.projectName, deps.vercel))?.production : undefined
    const seenAt = production && pickHost(page.projectName, production.hosts)
    if (seenAt && production.deploymentId && (await addressShows(seenAt, showsBuild, deps))) return { status: "live", host: seenAt, deploymentId: production.deploymentId }
    return { status: "failed", host }
  }
  if (page.status === "live" && host && (await addressShows(host, showsBuild, deps, 1))) return { status: "live", host }
  if (!deps.vercel) return { status: page.status, host }

  const deployment = await getDeployment(deploymentId, deps.vercel)
  if (deployment.state === "failed" || deployment.state === "missing") return { status: "failed", host }
  if (deployment.state === "building") return { status: "building", host }
  const found = await hostOf(page, deploymentId, deployment.hosts, deps.vercel)
  if (found && (await addressShows(found, showsBuild, deps))) return { status: "live", host: found }
  const waited = deps.now() - Math.max(Date.parse(page.updatedAt), deployment.readyAt ?? 0)
  return { status: page.status === "building" && waited < VERIFY_LIMIT_MS ? "building" : "unverified", host: found ?? host }
}

/** Null when the page was deleted while we looked. */
async function refresh(page: PageRecord, deps: PublishDeps): Promise<PageRecord | null> {
  if (!isActive(page)) return page
  let seen: Seen
  try {
    seen = await observe(page, deps)
  } catch (error) {
    if (!(error instanceof PublishError)) throw error
    logCode(error)
    return page
  }
  if (seen.status === page.status && seen.host === page.host) return page
  const same = (current: PageRecord) => isActive(current) && current.deploymentId === page.deploymentId && current.buildId === page.buildId
  // updatedAt stays: it says when the user last published, and the time limits count from it.
  return (await changePage(page.id, deps.kv, (current) => (same(current) ? { ...current, ...seen } : null))) ?? readPage(page.id, deps.kv)
}

export async function getPage(vaultId: string, pageId: string, deps: PublishDeps): Promise<PageResult> {
  const page = await readPage(pageId, deps.kv)
  if (page?.vaultId !== vaultId) return NOT_FOUND
  const current = await refresh(page, deps)
  return current ? { ok: true, page: toPageView(current) } : NOT_FOUND
}

/** Reads storage only. Call `findOlderPages` first to offer pages from before each job had its own. */
export async function listPages(vaultId: string, kv: KV): Promise<PageView[]> {
  return (await pagesOfVault(vaultId, kv)).map(toPageView)
}

/** For the job delete route: true unless we know the page is gone. */
export async function hasPublicPage(vaultId: string, applicationId: string, kv: KV): Promise<boolean> {
  const page = await readPage(pageIdFor(vaultId, applicationId), kv)
  return page !== null && page.status !== "removed" && page.status !== "taken_down"
}
