import type { ApplicationRecord } from "@/lib/schemas/application"
import { sentencePath, type Removed } from "@/lib/schemas/tailor"
import { runCheck } from "@/lib/tailor/checked"
import { outputVault } from "@/lib/tailor/output-vault"
import type { TailorDeps } from "@/lib/tailor/ports"
import type { StoredVault } from "@/lib/vault/repo"
import { stampDraft, textStandings } from "./check-stamp"
import { draftFromTexts, draftTexts, rebuildDraft, type CheckedText, type DraftText } from "./draft-texts"
import { MAX_EDIT_CHARS, type EditResult } from "./requests"

type Failure = { ok: false; status: number; code: string; error: string }
const fail = (status: number, code: string, error: string): Failure => ({ ok: false, status, code, error })

const CHECK_DOWN = fail(503, "ai_down", "We could not check the text right now. Nothing was changed. Please try again.")

const DETAILS: Record<Removed["reason"], string> = {
  unknown_fact: "This uses something that is not in your confirmed facts.",
  unconfirmed_fact: "This uses a fact you have not confirmed yet.",
  number_mismatch: "A number in this sentence is not in your confirmed facts.",
  unsupported: "Your confirmed facts do not back this sentence up.",
}

export interface CheckContext {
  record: ApplicationRecord
  stored: StoredVault
  deps: TailorDeps
}

/** Text keeps its state only while everything behind it is unchanged. */
function currentTexts(record: ApplicationRecord, stored: StoredVault): CheckedText[] {
  return textStandings(record, stored.vault).map(({ standing, ...item }) => ({
    ...item,
    state: standing === "current" ? (record.check.states[item.path] ?? "not_checked") : "not_checked",
  }))
}

/**
 * Changes, or removes, one piece of text. Only that text is checked, so the check of the others does not
 * become newer: the earlier expiry stays. Text the facts do not support is never put into the draft.
 */
export async function editText(
  { record, stored, deps }: CheckContext,
  edit: { path: string; text: string; factIds: string[] },
): Promise<Failure | { ok: true; record: ApplicationRecord | null; result: EditResult }> {
  const text = edit.text.trim()
  if (text.length > MAX_EDIT_CHARS) return fail(400, "too_long", `Keep it under ${MAX_EDIT_CHARS} characters.`)

  const texts = currentTexts(record, stored)
  const isTagline = edit.path === sentencePath("tagline")
  const target: DraftText | undefined =
    texts.find((item) => item.path === edit.path) ?? (isTagline ? { path: edit.path, section: "tagline", text: "", factIds: [] } : undefined)
  if (!target) return fail(404, "not_found", "That sentence is no longer in this job. Reload the page and try again.")

  const save = (next: CheckedText[], result: EditResult) => {
    const { draft, states } = rebuildDraft(next)
    const vault = outputVault(stored.vault, record.selection)
    const fresh = stampDraft({ draft, states, vault, vaultVersion: stored.version, now: deps.now() })
    const check = { ...fresh, checkedAt: record.check.checkedAt, expiresAt: record.check.expiresAt }
    return { ok: true as const, record: { ...record, draft, check, updatedAt: deps.now().toISOString() }, result }
  }

  const others = texts.filter((item) => item.path !== edit.path)
  if (text === "") return save(others, { status: "supported" })

  const candidate: DraftText = { ...target, text, factIds: isTagline ? [] : [...new Set(edit.factIds)] }
  const probe = draftFromTexts([candidate])
  const vault = outputVault(stored.vault, record.selection)
  const checked = await runCheck(deps, probe, vault, deps.llm, { jobTitle: record.job.title, onUnavailable: "mark" })
  if (!checked) return CHECK_DOWN

  const [kept] = draftTexts(checked.clean)
  if (kept?.text !== text) {
    const reason = checked.removed[0]?.reason ?? "unsupported"
    return { ok: true, record: null, result: { status: "unsupported", reason, detail: DETAILS[reason] } }
  }

  const state = checked.states[kept.path]
  const edited: CheckedText = { ...candidate, state }
  const next = others.length === texts.length ? [edited, ...texts] : texts.map((item) => (item.path === edit.path ? edited : item))
  return save(
    next,
    state === "not_checked"
      ? { status: "not_checked", detail: "We could not check this sentence right now. It is saved, but this job cannot be published until it is checked." }
      : { status: "supported" },
  )
}

/** Runs the full check again on the text as it is. Text that fails moves to `removed`. */
export async function recheck({ record, stored, deps }: CheckContext): Promise<Failure | { ok: true; record: ApplicationRecord }> {
  const vault = outputVault(stored.vault, record.selection)
  const checked = await runCheck(deps, record.draft, vault, deps.llm, { jobTitle: record.job.title, onUnavailable: "mark" })
  // An AI check that did not run must not turn text that passed before into "not checked".
  if (!checked || Object.values(checked.states).includes("not_checked")) return CHECK_DOWN

  const { draft, states } = rebuildDraft(draftTexts(checked.clean).map((item) => ({ ...item, state: checked.states[item.path] })))
  const now = deps.now()
  return {
    ok: true,
    record: {
      ...record,
      draft,
      removed: [...record.removed, ...checked.removed].slice(-100),
      check: stampDraft({ draft, states, vault, vaultVersion: stored.version, now }),
      updatedAt: now.toISOString(),
    },
  }
}
