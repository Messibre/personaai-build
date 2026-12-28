import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { Draft } from "@/lib/schemas/draft"
import type { ApplicationView } from "@/lib/applications/requests"
import type { Vault } from "@/lib/schemas/vault"
import { addFacts, confirmFact, createEmptyVault, upsertProject } from "@/lib/vault/ops"
import { draftFollowingLeads } from "../rewrite/helpers"
import { loadAlexVault, loadResumeOnlyVault } from "../vault/helpers"
import { type Analysis, JOBS, confirmDetails, confirmedFactIds, draftSentences, draftText, finishedId, generateBody, isolatedEnv, json, openBrowser, scriptedLLM, visibleText } from "../helpers/e2e"

const holder = vi.hoisted(() => ({ client: undefined as unknown }))
vi.mock("@/lib/llm", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/llm")>()), getLLMClient: () => holder.client }))

import { GET as readApplication } from "@/app/api/applications/[id]/route"
import { POST as analyze } from "@/app/api/tailor/analyze/route"
import { POST as generate } from "@/app/api/tailor/generate/route"

function thirdVault(): Vault {
  let vault = createEmptyVault("Robin Mensah")
  vault = upsertProject(vault, { id: "proj_ledger-ai", name: "ledger-ai", techs: ["Python"], facts: [] })
  vault = addFacts(vault, { type: "project", id: "proj_ledger-ai" }, [
    { text: "Retrieval pipeline that answers ledger questions with cited LLM responses", kind: "built", source: "user", confirmed: false },
    { text: "Evaluation suite of 120 labelled questions run on every prompt change", kind: "metric", source: "user", confirmed: false },
    { text: "Cut answer latency by 7 seconds with a smaller embeddings model", kind: "outcome", source: "user", confirmed: false },
  ])
  const [built, evals] = vault.projects[0].facts
  vault = confirmFact(vault, built.id)
  return confirmFact(vault, evals.id)
}

const VAULTS: Array<[string, () => Vault]> = [
  ["alex-chen", loadAlexVault],
  ["resume-only", loadResumeOnlyVault],
  ["robin-mensah", thirdVault],
]

/** A model that tries every kind of cheating at once, on top of an honest draft. */
function cheatingRewrite(context: Parameters<typeof draftFollowingLeads>[0]): Draft {
  const honest = draftFollowingLeads(context)
  const firstProject = honest.projects[0]
  const anyId = context.projects[0]?.facts[0]?.id ?? "fact_missing"
  return {
    ...honest,
    tagline: `${honest.tagline} who led 400 engineers`,
    about: [...honest.about, { text: "Invented a quantum compiler used by 9000 companies", factIds: ["fact_does-not-exist"] }],
    projects: firstProject
      ? [{ ...firstProject, sentences: [...firstProject.sentences, { text: `${firstProject.sentences[0]?.text ?? "Shipped it"} to 3 million users`, factIds: [anyId] }] }, ...honest.projects.slice(1)]
      : honest.projects,
  }
}

const numbersIn = (text: string) => text.match(/\d+(?:[.,]\d+)*/g) ?? []

describe("Product invariants across three vaults and four postings", () => {
  beforeEach(() => {
    isolatedEnv()
  })
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  for (const [vaultName, load] of VAULTS) {
    for (const [postingName, posting] of Object.entries(JOBS)) {
      it(`${vaultName} x ${postingName}`, async () => {
        const browser = await openBrowser(confirmDetails(load()))
        const vault = await browser.vault()
        const llm = scriptedLLM({ rewrite: cheatingRewrite })
        holder.client = llm.client

        const analyzed = await browser.call(analyze, "POST", "/api/tailor/analyze", { postingText: posting })
        if ([...vault.projects, ...vault.experience].every((item) => !item.facts.some((fact) => fact.confirmed))) {
          expect(analyzed.status).toBe(400)
          expect(await json(analyzed)).toMatchObject({ code: "vault_empty" })
          return
        }
        expect(analyzed.status).toBe(200)
        const analysis = await json<Analysis>(analyzed)

        const id = await finishedId(await browser.call(generate, "POST", "/api/tailor/generate", generateBody(vault, analysis, posting)))
        const { application } = await json<{ application: ApplicationView }>(await browser.call(readApplication, "GET", `/api/applications/${id}`))
        const output = { draft: application.draft, ...application.outputs }

        const confirmed = confirmedFactIds(vault)
        const confirmedTexts = [...vault.projects, ...vault.experience].flatMap((o) => o.facts).filter((f) => f.confirmed).map((f) => f.text)
        const unconfirmedTexts = [...vault.projects, ...vault.experience].flatMap((o) => o.facts).filter((f) => !f.confirmed).map((f) => f.text)

        // 1. Every cited fact exists and is confirmed.
        for (const sentence of draftSentences(output.draft)) {
          expect(sentence.factIds.length).toBeGreaterThan(0)
          for (const id of sentence.factIds) expect(confirmed.has(id), id).toBe(true)
        }

        // 2. The checker never writes: a shipped sentence is what the model wrote, or a cited fact word for word.
        expect(llm.rewritten).toHaveLength(1)
        const written = new Set(draftSentences(llm.rewritten[0]).map((s) => s.text))
        const factText = new Map([...vault.projects, ...vault.experience].flatMap((o) => o.facts).map((f) => [f.id, f.text]))
        for (const sentence of draftSentences(output.draft)) {
          expect(written.has(sentence.text) || sentence.factIds.some((id) => factText.get(id) === sentence.text), sentence.text).toBe(true)
        }
        expect(draftText(output.draft)).not.toMatch(/quantum|400 engineers|3 million/)

        // 3. No number appears that the confirmed facts do not contain.
        const allowed = new Set(confirmedTexts.flatMap(numbersIn))
        for (const value of [...numbersIn(draftText(output.draft)), ...numbersIn(output.noteText)]) {
          expect(allowed.has(value), `number ${value}`).toBe(true)
        }

        // 4. Unconfirmed fact text never reaches a prompt or the output.
        const prompts = llm.allPromptText()
        for (const text of unconfirmedTexts) {
          expect(prompts).not.toContain(text)
          expect(draftText(output.draft)).not.toContain(text)
          for (const shipped of [output.noteText, output.resumeText, visibleText(output.resumeHtml), visibleText(output.portfolioHtml)]) expect(shipped).not.toContain(text)
        }

        // 5. Everything was checked, so the job could be published, and the vault is as it was.
        expect(application.blocked).toBeNull()
        expect(await browser.vault()).toEqual(vault)
      })
    }
  }
})
