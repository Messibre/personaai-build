import type { FactSource, Vault } from "@/lib/schemas/vault"
import { nextTimestamp } from "@/lib/vault/ops"
import { reviewItems, type ReviewItem } from "@/lib/vault/usable"
import { mergeVaults } from "./merge-vault"

/** What the user did in this visit. Everything else comes from the vault itself. */
export interface ReviewState {
  /** Ids of items to ask about at the end. */
  later: string[]
  /** How many were kept, fixed or removed. */
  decided: number
  /** The group the user jumped to. It goes first until it is done. */
  group: string | null
  /** Set after an undo, so the same item comes back. */
  shown: string | null
  history: Step[]
}

export type Verdict = "kept" | "fixed" | "removed"
export type Step = { did: Verdict; item: ReviewItem; before: Vault; after: Vault } | { did: "later"; item: ReviewItem }

export const NOTHING_DONE: ReviewState = { later: [], decided: 0, group: null, shown: null, history: [] }

const MAX_UNDO = 50

export interface ReviewGroup {
  name: string
  left: number
}

export interface ReviewView {
  /** Null when only skipped items are left, or nothing at all. */
  current: ReviewItem | null
  position: number
  total: number
  groups: ReviewGroup[]
  skipped: number
}

export function reviewView(vault: Vault, state: ReviewState): ReviewView {
  const items = reviewItems(vault)
  const later = new Set(state.later)
  const open = items.filter((item) => !later.has(item.id))
  const skipped = items.length - open.length
  const current = open.find((item) => item.id === state.shown) ?? open.find((item) => item.group === state.group) ?? open[0] ?? null
  const groups = new Map<string, number>()
  for (const item of open) groups.set(item.group, (groups.get(item.group) ?? 0) + 1)
  return {
    current,
    position: state.decided + skipped + 1,
    total: state.decided + items.length,
    groups: [...groups].map(([name, left]) => ({ name, left })),
    skipped,
  }
}

const remember = (state: ReviewState, step: Step): Step[] => [...state.history, step].slice(-MAX_UNDO)

/** After an answer the queue goes on in the same project or job. */
export function decide(state: ReviewState, step: Extract<Step, { did: Verdict }>): ReviewState {
  return { ...state, decided: state.decided + 1, group: step.item.group, shown: null, history: remember(state, step) }
}

export function skip(state: ReviewState, item: ReviewItem): ReviewState {
  return { ...state, later: [...state.later, item.id], group: item.group, shown: null, history: remember(state, { did: "later", item }) }
}

export function takeBack(state: ReviewState): { state: ReviewState; step: Step } | null {
  const step = state.history.at(-1)
  if (!step) return null
  const back = { ...state, history: state.history.slice(0, -1), group: step.item.group, shown: step.item.id }
  if (step.did === "later") return { step, state: { ...back, later: state.later.filter((id) => id !== step.item.id) } }
  return { step, state: { ...back, decided: Math.max(0, state.decided - 1) } }
}

const content = ({ updatedAt: _updatedAt, tailoringPreferences: _preferences, ...rest }: Vault) => JSON.stringify(rest)

/** Takes back one change. What another tab saved in the meantime stays. */
export function undoChange(current: Vault, before: Vault, after: Vault): Vault {
  const vault = content(current) === content(after) ? before : mergeVaults(after, before, current).vault
  return { ...vault, updatedAt: nextTimestamp(current.updatedAt) }
}

export type ReviewKey = "keep" | "fix" | "remove" | "undo" | "later"
const KEYS: Record<string, ReviewKey> = { k: "keep", f: "fix", r: "remove", u: "undo", l: "later" }

interface Pressed {
  key: string
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
  repeat: boolean
}

/** A held key does nothing: that would confirm facts nobody read. */
export function reviewKey({ key, ctrlKey, metaKey, altKey, repeat }: Pressed): ReviewKey | null {
  if (ctrlKey || metaKey || altKey || repeat) return null
  return KEYS[key.toLowerCase()] ?? null
}

const SOURCE: Record<FactSource, string> = {
  github: "From GitHub",
  notion: "From Notion",
  resume: "From your resume",
  user: "Written by you",
  "ai-draft": "Suggested from your README",
}
export const sourceLabel = (source: FactSource) => SOURCE[source]

const plain = (text: string) => text.replace(/\s+/g, " ").trim().replace(/[.;,]$/, "").toLowerCase()
export const sameText = (a: string, b: string) => plain(a) === plain(b)
