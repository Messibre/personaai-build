import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { FACTS, FOLLOWED, HERO, POSTING, RESULT, SHARED, type SampleRemoved, type SampleSentence } from "@/components/landing/sample"
import { approvesEverything } from "@/evals/truth/run"
import { checkDraft } from "@/lib/check/check-draft"
import { analyzeJob } from "@/lib/job/analyze"
import { detectGaps } from "@/lib/job/gaps"
import { MockClient } from "@/lib/llm/mock"
import type { Draft } from "@/lib/schemas/draft"
import { vaultSchema } from "@/lib/schemas/vault"
import { confirmDetails } from "../helpers/e2e"

const vault = confirmDetails(vaultSchema.parse(JSON.parse(readFileSync("fixtures/vaults/alex-chen.json", "utf8"))))
const posting = readFileSync("fixtures/jobs/frontend-engineer.txt", "utf8")
const resume = readFileSync("fixtures/personas/alex-chen/resume.txt", "utf8")
const facts = new Map([...vault.projects, ...vault.experience].flatMap((owner) => owner.facts).map((fact) => [fact.id, fact]))

const EMPTY: Draft = { tagline: "", about: [], projects: [], resumeBullets: [], note: [] }
const cite = ({ text, factId }: SampleSentence | SampleRemoved) => ({ text, factIds: [factId] })

const resumeSentences = RESULT.resume.flatMap((job) => [...job.sentences])
const supported: SampleSentence[] = [HERO.sentence, SHARED.sentence, FOLLOWED.sentence, ...RESULT.page.flatMap((project) => [...project.sentences]), ...resumeSentences, ...RESULT.note]
const removed: SampleRemoved[] = [HERO.removed, SHARED.removed, ...RESULT.removed]

describe("the sample on the landing page", () => {
  it("shows facts exactly as they are in the invented vault", () => {
    for (const [id, fact] of Object.entries(FACTS)) expect(facts.get(id)?.text).toBe(fact.text)
  })

  it("keeps every sentence that is shown as supported", async () => {
    const draft: Draft = {
      ...EMPTY,
      about: [HERO.sentence, SHARED.sentence, FOLLOWED.sentence].map(cite),
      projects: RESULT.page.map(({ projectId, sentences }) => ({ projectId, sentences: sentences.map(cite) })),
      resumeBullets: resumeSentences.map(cite),
      note: RESULT.note.map(cite),
    }
    // Reworded text needs an AI yes. This one always says yes, so only the code can take a sentence out here.
    const result = await checkDraft(draft, vault, approvesEverything)
    expect(result.removed).toEqual([])
  })

  it("rests supported sentences on confirmed facts, and says 'your own words' only for exact text", () => {
    for (const { text, factId, state } of supported) {
      const fact = facts.get(factId)
      expect(fact?.confirmed, text).toBe(true)
      expect(state === "exact", text).toBe(text === fact?.text)
    }
  })

  it("really takes out every sentence that is shown as taken out, for the reason shown", async () => {
    const result = await checkDraft({ ...EMPTY, about: removed.map(cite) }, vault, approvesEverything)
    expect(result.removed.map(({ text, reason }) => ({ text, reason }))).toEqual(removed.map(({ text, reason }) => ({ text, reason })))
  })

  it("quotes the posting and the resume word for word", () => {
    for (const line of Object.values(POSTING)) expect(posting).toContain(line)
    expect(resume).toContain(FOLLOWED.before + FOLLOWED.found + FOLLOWED.after)
  })

  it("lists only gaps that the product finds", async () => {
    const analysis = await analyzeJob(new MockClient(), posting)
    if (!analysis.ok) throw new Error("The sample posting must be readable")
    const labels = detectGaps(analysis.data, vault).map((gap) => gap.label)
    for (const gap of RESULT.gaps) expect(labels).toContain(gap)
  })
})
