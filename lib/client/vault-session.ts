import type { Vault } from "@/lib/schemas/vault"
import { mergeVaults, type Clash } from "./merge-vault"
import { asFailure, request, RequestFailure, setVaultRef } from "./request"

export interface LinkInfo {
  createdAt: string
  legacy: boolean
  savedAt?: string
}

export interface VaultAnswer {
  vault: Vault
  version: number
  link: LinkInfo
}

export type VaultState =
  | { status: "loading" }
  | { status: "locked" }
  | { status: "failed"; failure: RequestFailure }
  | {
      status: "open"
      vault: Vault
      link: LinkInfo
      saving: boolean
      /** Set when the last save did not work. The change is still on the screen and `retry` sends it again. */
      failure: RequestFailure | null
      /** Things that were changed here and in another tab. */
      clashes: Clash[]
    }

export type Change = (vault: Vault) => Vault

const MAX_TRIES = 4

/**
 * The open vault in this tab. A change shows at once and is saved in order, one request at a time.
 * When another tab saved first, both sets of changes are merged and saved again.
 */
export class VaultSession {
  private state: VaultState = { status: "loading" }
  private readonly listeners = new Set<() => void>()
  /** What the server has, as far as this tab knows. */
  private saved: { vault: Vault; version: number } | null = null
  private saving: Promise<void> | null = null
  /** Counts what this tab opened, so a slow answer about an older state cannot replace a newer one. */
  private turn = 0

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }
  readonly snapshot = () => this.state

  private set(state: VaultState) {
    this.state = state
    for (const listener of this.listeners) listener()
  }

  async load(): Promise<void> {
    const turn = (this.turn += 1)
    try {
      const answer = await request<VaultAnswer>("/api/vault")
      if (turn === this.turn) this.open(answer)
    } catch (error) {
      if (turn !== this.turn) return
      const failure = asFailure(error)
      this.set(failure.kind === "locked" ? { status: "locked" } : { status: "failed", failure })
    }
  }

  open({ vault, version, link }: VaultAnswer): void {
    this.turn += 1
    setVaultRef(vault.id)
    this.saved = { vault, version }
    this.set({ status: "open", vault, link, saving: false, failure: null, clashes: [] })
  }

  setLink(link: LinkInfo): void {
    if (this.state.status === "open") this.set({ ...this.state, link })
  }

  close(): void {
    this.turn += 1
    setVaultRef(null)
    this.saved = null
    this.set({ status: "locked" })
  }

  /** Shows the change now and saves it. Resolves when everything so far is saved, rejects when it is not. */
  change(apply: Change): Promise<void> {
    if (this.state.status !== "open") return Promise.reject(new RequestFailure("locked", "Your work is not open in this tab.", "locked"))
    this.set({ ...this.state, vault: apply(this.state.vault), failure: null })
    return this.save()
  }

  readonly retry = (): Promise<void> => this.save()

  settle(clash: Clash, choice: "mine" | "theirs" | "both"): Promise<void> {
    if (this.state.status !== "open") return Promise.resolve()
    this.set({ ...this.state, clashes: this.state.clashes.filter((item) => item !== clash) })
    if (choice === "theirs") return Promise.resolve()
    return this.change((choice === "both" && clash.keepBoth) || clash.useMine)
  }

  private save(): Promise<void> {
    this.saving ??= this.saveAll().finally(() => {
      this.saving = null
    })
    return this.saving
  }

  private async saveAll(): Promise<void> {
    let conflicts = 0
    while (this.state.status === "open" && this.saved && this.state.vault !== this.saved.vault) {
      const sent = this.state.vault
      const base = this.saved
      this.set({ ...this.state, saving: true })
      try {
        const answer = await request<{ vault: Vault; version: number }>("/api/vault", { method: "PUT", body: { vault: sent, baseVersion: base.version } })
        this.accept(sent, answer)
      } catch (error) {
        const failure = asFailure(error)
        const newer = failure.kind === "conflict" ? (failure.body as { vault?: Vault; version?: number }) : {}
        if (newer.vault && newer.version !== undefined && (conflicts += 1) < MAX_TRIES) {
          this.rebase(base.vault, { vault: newer.vault, version: newer.version })
          continue
        }
        if (failure.kind === "locked") this.close()
        else if (this.state.status === "open") this.set({ ...this.state, saving: false, failure })
        throw failure
      }
    }
  }

  private accept(sent: Vault, saved: { vault: Vault; version: number }) {
    if (this.state.status !== "open") return
    this.saved = saved
    // A change made while the request was running goes on top of what was saved.
    const vault = this.state.vault === sent ? saved.vault : { ...this.state.vault, updatedAt: saved.vault.updatedAt }
    this.set({ ...this.state, vault, saving: false, failure: null })
  }

  private rebase(base: Vault, newer: { vault: Vault; version: number }) {
    if (this.state.status !== "open") return
    const { vault, clashes } = mergeVaults(base, this.state.vault, newer.vault)
    this.saved = newer
    const known = new Set(clashes.map((item) => item.id))
    this.set({ ...this.state, vault, clashes: [...this.state.clashes.filter((item) => !known.has(item.id)), ...clashes] })
  }
}
