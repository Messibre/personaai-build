import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { DeletedSummary, publicPages } from "@/components/settings/delete-work"
import { AnswerForm } from "@/components/vault/answer-form"
import { Evidence } from "@/components/vault/evidence"
import { Overview } from "@/components/vault/overview"
import { ReviewDone } from "@/components/vault/review-done"
import { VaultSession } from "@/lib/client/vault-session"
import type { PageView } from "@/lib/schemas/page"
import type { Vault } from "@/lib/schemas/vault"
import { createEmptyVault } from "@/lib/vault/ops"
import { confirmedSummary, keepItem, reviewItems } from "@/lib/vault/usable"
import { loadAlexVault } from "../vault/helpers"

const nothing = () => undefined
const overview = (vault: Vault, more = {}) => renderToStaticMarkup(createElement(Overview, { vault, linkUnsaved: false, oldLink: false, onOpen: nothing, onAdd: nothing, ...more }))
const allKept = () => {
  let vault = loadAlexVault()
  for (let [item] = reviewItems(vault); item; [item] = reviewItems(vault)) vault = keepItem(vault, item)
  return vault
}

describe("My work", () => {
  it("leads to the review while something is left, and to a job when nothing is", () => {
    const vault = loadAlexVault()
    const html = overview(vault)
    expect(html).toContain(`${confirmedSummary(vault).toReview} things still to check`)
    expect(html).toContain('href="/vault/review"')
    expect(html).not.toContain('href="/jobs/new"')
    const done = overview(allKept())
    expect(done).toContain('href="/jobs/new"')
    expect(done).not.toContain("still to check")
  })
  it("is an index: no fact text and few buttons", () => {
    const vault = loadAlexVault()
    const html = overview(vault)
    for (const project of vault.projects) for (const fact of project.facts) expect(html).not.toContain(fact.text)
    expect(html.match(/<(button|a) /g)?.length).toBeLessThan(20)
  })
  it("reminds about the link until it was checked", () => {
    expect(overview(loadAlexVault(), { linkUnsaved: true })).toContain("not checked that you saved your private link")
    expect(overview(loadAlexVault())).not.toContain("private link")
  })
  it("says what to do when it is empty", () => expect(overview(createEmptyVault("Sam"))).toContain('href="/start"'))
})

describe("evidence", () => {
  const show = (text: string, evidence?: string) => renderToStaticMarkup(createElement(Evidence, { text, source: "resume", evidence }))
  it("shows the quote, or says that it is the same", () => {
    expect(show("Made it fast", "reducing load time from 4s to 1s")).toContain("“reducing load time from 4s to 1s”")
    expect(show("Made it fast", "Made it fast.")).toContain("word for word")
    expect(show("Made it fast")).toContain("There is no quote")
  })
  it("shows markup in a quote as text", () => {
    const html = show("x", '<img src=x onerror="alert(1)">')
    expect(html).not.toContain("<img")
    expect(html).toContain("&lt;img")
  })
})

it("asks a follow-up when the README has no answer, with an empty field and no quote", () => {
  const [project] = loadAlexVault().projects
  const draft = { questionId: "decided" as const, status: "needs_user" as const, followUp: "Why <b>canvas</b>?" }
  const html = renderToStaticMarkup(createElement(AnswerForm, { project, questionId: "decided", draft, session: new VaultSession(), onSkip: nothing }))
  expect(html).toContain("Your README does not say. Why &lt;b&gt;canvas&lt;/b&gt;?")
  expect(html).toMatch(/<textarea[^>]*><\/textarea>/)
  expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Save my answer/)
  expect(html).not.toContain("From your README")
})

describe("the end of the review", () => {
  const done = (vault: Vault, skipped: number) => renderToStaticMarkup(createElement(ReviewDone, { vault, decided: 3, skipped, onSkipped: nothing }))
  it("says what was left and that confirmed is not verified", () => {
    expect(done(loadAlexVault(), 2)).toContain("2 things left for later")
    expect(done(allKept(), 0)).toContain("PersonaAI did not verify it")
  })
  it("does not offer a job when there is no fact", () => {
    const html = done(createEmptyVault("Sam"), 0)
    expect(html).not.toContain("/jobs/new")
    expect(html).toContain("no confirmed fact yet")
  })
})

describe("deleting", () => {
  const page = (id: string, status: PageView["status"]): PageView => ({ id, status, jobTitle: id, indexable: false, createdAt: "", updatedAt: "" })
  it("lists only pages that people can open", () => {
    expect(publicPages([page("a", "live"), page("b", "removed"), page("c", "remove_failed"), page("d", "taken_down"), page("e", "failed")]).map((item) => item.id)).toEqual(["a", "c"])
  })
  it("names a page that is still public, with its address and what to do", () => {
    const html = renderToStaticMarkup(createElement(DeletedSummary, { pages: [{ url: "https://a.example", jobTitle: "Nurse", removed: true }, { url: "https://b.example", jobTitle: "Cook", removed: false }] }))
    expect(html).toContain("The page for Nurse is offline")
    expect(html).toMatch(/Still public[\s\S]*Cook[\s\S]*href="https:\/\/b\.example"[\s\S]*href="\/report"/)
  })
  it("does not talk about public pages when none is left", () => {
    expect(renderToStaticMarkup(createElement(DeletedSummary, { pages: [] }))).not.toContain("Still public")
  })
})
