import { getKV, type KV } from "@/lib/kv"
import type { PageView } from "@/lib/schemas/page"
import { publishDeps } from "./http"
import * as removal from "./removal"
import * as service from "./service"

/* What other parts of the app may call. Server only. */

export type { RemovedPage } from "./removal"
export type { PublicInfo } from "./public-info"

/** For vault deletion. Call it before the vault is removed, because older pages are found through the vault. */
export function removePagesForVault(vaultId: string): Promise<removal.RemovedPage[]> {
  return removal.removePagesForVault(vaultId, publishDeps())
}

/** For vault deletion when the pages stay online. Also before the vault is removed. */
export function leavePagesOnline(vaultId: string): Promise<removal.RemovedPage[]> {
  return removal.leavePagesOnline(vaultId, publishDeps())
}

/** For job deletion: true unless we know the page is gone. */
export function hasPublicPage(vaultId: string, applicationId: string, kv: KV = getKV()): Promise<boolean> {
  return service.hasPublicPage(vaultId, applicationId, kv)
}

/** For the export file. Reads storage only. */
export function listPages(vaultId: string, kv: KV = getKV()): Promise<PageView[]> {
  return service.listPages(vaultId, kv)
}
