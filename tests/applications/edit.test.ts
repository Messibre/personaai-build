import { describe, expect, it } from "vitest"
import { blockedReason } from "@/lib/applications/check-stamp"
import { editText, recheck, type CheckContext } from "@/lib/applications/edit"
import { draftTexts } from "@/lib/applications/draft-texts"
import { renderApplication } from "@/lib/applications/render"
import type { CheckOptions, TailorDeps } from "@/lib/tailor/ports"
import type { StoredVault } from "@/lib/vault/repo"
import type { Vault } from "@/lib/schemas/vault"
import type { Draft } from "@/lib/schemas/draft"
import { checkedByAI, makeDeps } from "../tailor/helpers"
import { BUILT, NOW, sampleRecord, sampleVault } from "./helpers"

const LATER = new Date(NOW.getTime() + 24 * 60 * 60 * 1000)

function context(vault: Vault = sampleVault(), checkDraft?: TailorDeps["checkDraft"], record = sampleRecord()): CheckContext {
  const stored: StoredVault = { vault, version: 7, meta: { createdAt: NOW.toISOString() } }
  return { record, stored, deps: makeDeps({ now: () => LATER, ...(checkDraft ? { checkDraft } : {}) }) }
}

const aiDown: TailorDeps["checkDraft"] = async (draft) => {
  const checked = checkedByAI(draft)
  return { ...checked, states: Object.fromEntries(Object.keys(checked.states).map((path) => [path, "not_checked" as const])) }
}

const EDIT = { path: "note.0", text: "At LoomFlow I cut Time to Interactive to 1.1s.", factIds: ["fact_lf-outcome"] }

async function edited(input: CheckContext, edit = EDIT) {
  const result = await editText(input, edit)
  if (!result.ok) throw new Error(result.code)
  return result
}

describe("editText", () => {
  it("checks only the touched sentence, and only marks what the AI could not check", async () => {
    const seen: Array<[Draft, CheckOptions | undefined]> = []
    const { record, result } = await edited(
      context(sampleVault(), async (draft, _vault, _llm, options) => {
        seen.push([draft, options])
        return checkedByAI(draft)
      }),
    )
    expect(result).toEqual({ status: "supported" })
    expect(record?.draft.note).toEqual([{ text: EDIT.text, factIds: EDIT.factIds }])
    expect(seen.map(([draft]) => draftTexts(draft).map((item) => item.text))).toEqual([[EDIT.text]])
    expect(seen[0][1]).toMatchObject({ onUnavailable: "mark" })
  })

  it("keeps the old expiry: the other sentences were not checked again", async () => {
    const { record } = await edited(context())
    expect(record?.check.expiresAt).toBe(sampleRecord().check.expiresAt)
    expect(record && blockedReason(record, sampleVault(), LATER)).toBeNull()
  })

  it("saves a sentence the AI could not check, but it blocks publishing", async () => {
    const { record, result } = await edited(context(sampleVault(), aiDown))
    expect(result.status).toBe("not_checked")
    expect(record?.check.states).toMatchObject({ "note.0": "not_checked", "about.0": "ai" })
    expect(record && blockedReason(record, sampleVault(), LATER)).toBe("not_checked")
  })

  it("does not save text the facts do not support, and says why", async () => {
    const refuse: TailorDeps["checkDraft"] = async (draft) => ({
      clean: { ...draft, note: [] },
      removed: [{ section: "note", text: draft.note[0].text, reason: "number_mismatch" }],
      states: {},
    })
    const { record, result } = await edited(context(sampleVault(), refuse))
    expect(record).toBeNull()
    expect(result).toEqual({ status: "unsupported", reason: "number_mismatch", detail: "A number in this sentence does not match your confirmed facts." })
  })

  it("changes nothing when the checker breaks or swaps the text", async () => {
    const broken: TailorDeps["checkDraft"] = async () => {
      throw new Error("down")
    }
    const swap: TailorDeps["checkDraft"] = async (draft) => checkedByAI({ ...draft, note: [{ ...draft.note[0], text: "Something else" }] })
    for (const checkDraft of [broken, swap]) {
      expect(await editText(context(sampleVault(), checkDraft), EDIT)).toMatchObject({ ok: false, status: 503, code: "ai_down" })
    }
  })

  it("removes a sentence for an empty text without a check, and moves the states along", async () => {
    const input = context(sampleVault(), async () => {
      throw new Error("must not be called")
    })
    input.record.check.states["projects.proj_canvas-flow.1"] = "exact"
    const { record } = await edited(input, { path: "projects.proj_canvas-flow.0", text: "  ", factIds: [] })
    expect(record?.draft.projects[0].sentences).toHaveLength(1)
    expect(record?.check.states["projects.proj_canvas-flow.0"]).toBe("exact")
    expect(record && blockedReason(record, sampleVault(), LATER)).toBeNull()
  })

  it("drops a project with no sentence left, and can bring a removed tagline back", async () => {
    const input = context()
    input.record.draft.projects[0].sentences.pop()
    const { record } = await edited(input, { path: "projects.proj_canvas-flow.0", text: "", factIds: [] })
    expect(record?.draft.projects).toEqual([])
    expect(record && renderApplication(record, sampleVault()).resumeText).not.toContain(BUILT)

    const untitled = await edited(context(), { path: "tagline", text: "", factIds: [] })
    expect(untitled.record?.draft.tagline).toBe("")
    const again = await edited({ ...context(), record: untitled.record ?? sampleRecord() }, { path: "tagline", text: "Builds canvas tools", factIds: [] })
    expect(again.record?.draft.tagline).toBe("Builds canvas tools")
  })

  it("marks another sentence as not checked when its fact changed in the meantime", async () => {
    const vault = sampleVault()
    vault.experience[0].facts[2].text = "Mentored 2 engineers"
    const { record } = await edited(context(vault))
    expect(record?.check.states).toMatchObject({ "resumeBullets.0": "not_checked", "about.0": "ai", "note.0": "ai" })
    expect(record && blockedReason(record, vault, LATER)).toBe("not_checked")
  })

  it("refuses a sentence that is gone and a text that is too long", async () => {
    expect(await editText(context(), { ...EDIT, path: "note.7" })).toMatchObject({ ok: false, status: 404, code: "not_found" })
    expect(await editText(context(), { ...EDIT, text: "x".repeat(401) })).toMatchObject({ ok: false, status: 400, code: "too_long" })
  })
})

describe("recheck", () => {
  it("checks everything again, moves what fails to removed and can be published again", async () => {
    const vault = sampleVault()
    vault.experience = vault.experience.filter((item) => item.id !== "exp_loomflow")
    const record = sampleRecord()
    expect(blockedReason(record, vault, LATER)).toBe("facts_changed")
    const checkDraft: TailorDeps["checkDraft"] = async (draft) =>
      checkedByAI({ ...draft, note: [] }, [{ section: "note", text: draft.note[0].text, reason: "unknown_fact" }])
    const result = await recheck(context(vault, checkDraft, record))
    expect(result.ok && result.record.removed.map((item) => item.text)).toEqual([record.draft.note[0].text])
    expect(result.ok && result.record.check).toMatchObject({ vaultVersion: 7, checkedAt: LATER.toISOString() })
    expect(result.ok && blockedReason(result.record, vault, LATER)).toBeNull()
  })

  it("keeps the earlier check when the AI check cannot run", async () => {
    expect(await recheck(context(sampleVault(), aiDown))).toMatchObject({ ok: false, status: 503, code: "ai_down" })
  })
})
