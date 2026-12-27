import type { Vault } from "@/lib/schemas/vault"
import { request } from "./request"
import type { LinkInfo, VaultAnswer, VaultSession } from "./vault-session"

/*
 * The private link is the only password. Its secret exists in the browser right after it is made, and only in the
 * memory of this tab: never in storage, and never in the address of a page we stay on.
 */

export interface HeldLink {
  vaultId: string
  secret: string
}

let held: HeldLink | null = null
const listeners = new Set<() => void>()

export function holdLink(next: HeldLink | null): void {
  held = next
  for (const listener of listeners) listener()
}
export const heldLink = (): HeldLink | null => held
export function onHeldLink(listener: () => void): () => void {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

export function privateLink(secret: string, origin: string): string {
  return `${origin}/open#k=${encodeURIComponent(secret)}`
}

const KEY = /^[A-Za-z0-9_-]{8,200}$/

/** Takes a whole link, an old link with `?id=`, or only the key. Null when there is no key in it. */
export function secretFrom(typed: string): string | null {
  const text = typed.trim().replace(/^[<"']+|[>"']+$/g, "")
  const inLink = /[#&]k=([^&\s]+)/.exec(text)?.[1] ?? /[?&]id=([^&#\s]+)/.exec(text)?.[1]
  if (inLink === undefined) return KEY.test(text) ? text : null
  try {
    const key = decodeURIComponent(inLink)
    return KEY.test(key) ? key : null
  } catch {
    // A broken % code: the link was cut off or changed.
    return null
  }
}

/** Reads the key from the address and takes it out of the address and the browser history. */
export function takeSecretFromAddress(): string | null {
  const { hash, pathname, search } = window.location
  if (!hash) return null
  window.history.replaceState(window.history.state, "", pathname + search)
  return secretFrom(hash)
}

const NEXT = ["/vault", "/jobs", "/jobs/new", "/pages", "/settings"] as const

/** Only our own pages, so a link cannot send people somewhere else. */
export function nextPage(wanted: string | null | undefined): (typeof NEXT)[number] {
  return NEXT.find((page) => page === wanted) ?? "/vault"
}

export const RECOVERY_FILE = "my-private-link.txt"

export function recoveryText(link: string, today: Date): string {
  return [
    "Your private link for PersonaAI",
    "",
    link,
    "",
    "This link opens your saved work: your facts, your jobs and your pages.",
    "It works like a house key. Anyone who has it can read, change and delete your work, so do not share it.",
    "We only keep a fingerprint of it. If you lose it, we cannot send it to you again.",
    "",
    "To use it: open the link in a browser. You can also go to the site, choose \"I have a private link\" and paste it.",
    "If somebody else saw it: open Settings and make a new link. This one then stops working.",
    "",
    `Made on ${today.toISOString().slice(0, 10)}. A newer link replaces this one.`,
    "",
  ].join("\n")
}

export function downloadFile(name: string, content: Blob): void {
  const url = URL.createObjectURL(content)
  const anchor = document.createElement("a")
  anchor.href = url
  anchor.download = name
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  // Some browsers start the download a moment later.
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export async function makeNewLink(session: VaultSession, vaultId: string): Promise<void> {
  const { secret, link } = await request<{ secret: string; link: LinkInfo }>("/api/vault/link", { method: "POST" })
  holdLink({ vaultId, secret })
  session.setLink(link)
}

/** The user pasted the link back. Resolves when it is the right one. */
export async function confirmLinkSaved(session: VaultSession, typed: string): Promise<void> {
  const { link } = await request<{ link: LinkInfo }>("/api/vault/link", { method: "PATCH", body: { secret: secretFrom(typed) ?? "" } })
  session.setLink(link)
  holdLink(null)
}

/** The open vault, or a new one when nothing is open here. Never makes a second vault because of a network error. */
export async function openOrCreateVault(session: VaultSession): Promise<Vault> {
  if (session.snapshot().status !== "open") await session.load()
  const state = session.snapshot()
  if (state.status === "open") return state.vault
  if (state.status === "failed") throw state.failure
  const answer = await request<VaultAnswer & { secret: string }>("/api/vault", { method: "POST", body: {} })
  holdLink({ vaultId: answer.vault.id, secret: answer.secret })
  session.open({ vault: answer.vault, version: answer.version, link: answer.link })
  return answer.vault
}
