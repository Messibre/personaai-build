import { describe, expect, it } from "vitest"
import { decide, NOTHING_DONE, reviewKey, reviewView, sameText, skip, takeBack, undoChange, type ReviewState } from "@/lib/client/review"
import type { Vault } from "@/lib/schemas/vault"
import { editFact, removeFact } from "@/lib/vault/ops"
import { keepItem, removeItem, reviewItems } from "@/lib/vault/usable"
import { loadAlexVault } from "../vault/helpers"

const start = loadAlexVault()
const total = reviewItems(start).length
const facts = (vault: Vault) => [...vault.projects, ...vault.experience].flatMap((owner) => owner.facts)
const ignoreTime = ({ updatedAt: _time, ...rest }: Vault) => rest

function now(vault: Vault, state: ReviewState) {
  const { current } = reviewView(vault, state)
  if (!current) throw new Error("The queue is empty")
  return current
}
function keep(vault: Vault, state: ReviewState): [Vault, ReviewState] {
  const item = now(vault, state)
  const after = keepItem(vault, item)
  return [after, decide(state, { did: "kept", item, before: vault, after })]
}

describe("the review queue", () => {
  it("counts up to the end while things are kept", () => {
    let [vault, state] = [start, NOTHING_DONE]
    const seen: string[] = []
    for (let step = 1; step <= total; step += 1) {
      expect(reviewView(vault, state)).toMatchObject({ position: step, total })
      seen.push(now(vault, state).id)
      ;[vault, state] = keep(vault, state)
    }
    expect(new Set(seen).size).toBe(total)
    expect(reviewView(vault, state)).toMatchObject({ current: null, skipped: 0, groups: [] })
  })

  it("leaves skipped things to the end and says how many there are", () => {
    const first = now(start, NOTHING_DONE)
    let state = skip(NOTHING_DONE, first)
    let vault = start
    expect(reviewView(vault, state)).toMatchObject({ position: 2, total, skipped: 1 })
    while (reviewView(vault, state).current) [vault, state] = keep(vault, state)
    expect(reviewView(vault, state)).toMatchObject({ current: null, skipped: 1 })
    expect(reviewItems(vault).map((item) => item.id)).toEqual([first.id])
  })

  it("jumps to a group, finishes it, and then goes on with the rest", () => {
    const [firstGroup, second] = reviewView(start, NOTHING_DONE).groups
    let [vault, state]: [Vault, ReviewState] = [start, { ...NOTHING_DONE, group: second.name }]
    for (let step = 0; step < second.left; step += 1) {
      expect(now(vault, state).group).toBe(second.name)
      ;[vault, state] = keep(vault, state)
    }
    expect(now(vault, state).group).toBe(firstGroup.name)
  })

  it("shows the same thing again after undo, also after Later", () => {
    const item = now(start, { ...NOTHING_DONE, group: "headless-tree-grid" })
    const [after, state] = keep(start, { ...NOTHING_DONE, group: "headless-tree-grid" })
    const back = takeBack(state)
    if (!back || back.step.did === "later") throw new Error("nothing to undo")
    const vault = undoChange(after, back.step.before, back.step.after)
    expect(ignoreTime(vault)).toEqual(ignoreTime(start))
    expect(reviewView(vault, back.state)).toMatchObject({ current: { id: item.id }, position: 1, total })

    const later = takeBack(skip(NOTHING_DONE, item))
    expect(reviewView(start, later?.state ?? NOTHING_DONE)).toMatchObject({ current: { id: item.id }, skipped: 0 })
    expect(takeBack(NOTHING_DONE)).toBeNull()
  })
})

describe("undoChange", () => {
  it("brings a removed thing back and keeps what another tab saved since", () => {
    const item = reviewItems(start).find((candidate) => candidate.value.kind === "fact")
    if (!item) throw new Error("no fact to review")
    const after = removeItem(start, item)
    const other = facts(after)[0]
    const current = editFact(after, other.id, "Changed in another tab")
    const undone = facts(undoChange(current, start, after))
    expect(undone.find((fact) => fact.id === item.targetId)).toMatchObject({ text: item.text, confirmed: false })
    expect(undone.find((fact) => fact.id === other.id)?.text).toBe("Changed in another tab")
  })

  it("puts a removed fact back in its old place, with a newer time", () => {
    const id = start.projects[0].facts[1].id
    const after = removeFact(start, id)
    const undone = undoChange({ ...after, updatedAt: "2030-01-01T00:00:00.000Z" }, start, after)
    expect(undone.projects).toEqual(start.projects)
    expect(undone.updatedAt > "2030-01-01T00:00:00.000Z").toBe(true)
  })
})

describe("reviewKey", () => {
  const press = (key: string, more = {}) => reviewKey({ key, ctrlKey: false, metaKey: false, altKey: false, repeat: false, ...more })
  it("knows the keys, in both cases", () => {
    expect(["k", "F", "r", "u", "L", "x"].map((key) => press(key))).toEqual(["keep", "fix", "remove", "undo", "later", null])
  })
  it("leaves browser shortcuts alone and never repeats a held key", () => {
    expect(press("r", { ctrlKey: true })).toBeNull()
    expect(press("k", { metaKey: true })).toBeNull()
    expect(press("k", { repeat: true })).toBeNull()
  })
})

it("sees when a quote says the same as the text", () => {
  expect(sameText("Built a  canvas editor.", "built a canvas editor")).toBe(true)
  expect(sameText("Led 5 people", "Led 15 people")).toBe(false)
})
