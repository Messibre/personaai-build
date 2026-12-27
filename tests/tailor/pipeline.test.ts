import { describe, expect, it } from "vitest"
import { draftTexts } from "@/lib/applications/draft-texts"
import { analyzeStage, generateStage, validatePicks, POSTING_LIMITS } from "@/lib/tailor/pipeline"
import { getTailorDeps } from "@/lib/tailor/wire"
import { analyzeJob as realAnalyzeJob } from "@/lib/job/analyze"
import { detectGaps as realDetectGaps } from "@/lib/job/gaps"
import { pickProjects as realPickProjects } from "@/lib/job/pick"
import { CANVAS_FLOW, clientReturning, MOTION_TOKENS } from "../rewrite/helpers"
import { checkedByAI, draftFollowingLeads, loadAlexVault, loadResumeOnlyVault, makeDeps, POSTING, unconfirmed, uxJob, uxPicks } from "./helpers"

const INTERNAL = "internal stack detail 7f3a"

describe("analyzeStage", () => {
  it("rejects a posting that is too short or too long", async () => {
    const vault = loadAlexVault()
    const short = await analyzeStage(makeDeps(), { vault, postingText: "x".repeat(POSTING_LIMITS.min - 1) })
    const long = await analyzeStage(makeDeps(), { vault, postingText: "x".repeat(POSTING_LIMITS.max + 1) })
    expect(short).toMatchObject({ ok: false, error: { code: "too_short" } })
    expect(long).toMatchObject({ ok: false, error: { code: "too_long" } })
  })

  it("returns job, gaps and picks for a confirmed vault", async () => {
    const result = await analyzeStage(makeDeps(), { vault: loadAlexVault(), postingText: POSTING })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.data.job.title).toBe(uxJob.title)
      expect(result.data.picks.length).toBeGreaterThan(0)
    }
  })

  it("reports vault_empty when neither projects nor experience has a confirmed fact", async () => {
    const vault = unconfirmed(loadAlexVault())
    vault.experience = vault.experience.map((item) => ({ ...item, facts: item.facts.map((fact) => ({ ...fact, confirmed: false })) }))
    const result = await analyzeStage(makeDeps(), { vault, postingText: POSTING })
    expect(result).toMatchObject({ ok: false, error: { code: "vault_empty" } })
  })

  it("accepts confirmed experience without projects", async () => {
    const vault = loadAlexVault()
    vault.projects = []
    const result = await analyzeStage(makeDeps(), { vault, postingText: POSTING })
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.data.picks).toEqual([])
    expect(validatePicks(vault, [])).toBeNull()
  })

  it("drops picks for unknown or unconfirmed projects and duplicates", async () => {
    const deps = makeDeps({
      pickProjects: () => [
        ...uxPicks,
        { projectId: MOTION_TOKENS, matchedRequirementIds: [], score: 0.1 },
        { projectId: "proj_ghost", matchedRequirementIds: [], score: 0.1 },
      ],
    })
    const result = await analyzeStage(deps, { vault: loadAlexVault(), postingText: POSTING })
    expect(result.ok && result.data.picks.map((pick) => pick.projectId)).toEqual([MOTION_TOKENS, CANVAS_FLOW])
  })

  it("never reports success when a G module throws, and does not leak the error", async () => {
    const boom = () => {
      throw new Error(INTERNAL)
    }
    const deps = makeDeps({ analyzeJob: async () => boom(), detectGaps: boom, pickProjects: boom })
    const result = await analyzeStage(deps, { vault: loadAlexVault(), postingText: POSTING })
    expect(result).toMatchObject({ ok: false, error: { code: "unavailable" } })
    expect(JSON.stringify(result)).not.toContain(INTERNAL)
  })

  it("runs end to end with the real G modules", async () => {
    const deps = makeDeps({ analyzeJob: realAnalyzeJob, detectGaps: realDetectGaps, pickProjects: realPickProjects })
    const result = await analyzeStage(deps, { vault: loadAlexVault(), postingText: POSTING })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data.job.requirements.length).toBeGreaterThanOrEqual(2)
    expect(result.data.picks.length).toBeGreaterThan(0)
  })

  it("maps an analyzer failure to a friendly error", async () => {
    const deps = makeDeps({ analyzeJob: async () => ({ ok: false, error: "boom" }) })
    const result = await analyzeStage(deps, { vault: loadAlexVault(), postingText: POSTING })
    expect(result).toMatchObject({ ok: false, error: { code: "analyze_failed" } })
    expect(JSON.stringify(result)).not.toContain("boom")
  })
})

describe("validatePicks", () => {
  const vault = loadAlexVault()
  it("accepts good picks", () => expect(validatePicks(vault, uxPicks)).toBeNull())
  it("rejects empty, duplicate, unknown and unconfirmed picks", () => {
    expect(validatePicks({ ...vault, experience: [] }, [])).not.toBeNull()
    expect(validatePicks(vault, [uxPicks[0], uxPicks[0]])).not.toBeNull()
    expect(validatePicks(vault, [{ projectId: "nope", matchedRequirementIds: [], score: 1 }])).not.toBeNull()
    expect(validatePicks(unconfirmed(vault), uxPicks)).not.toBeNull()
  })
})

describe("generateStage", () => {
  it("returns checked text with one state for every piece", async () => {
    const result = await generateStage(makeDeps(), { vault: loadAlexVault(), job: uxJob, picks: uxPicks })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data.removed).toEqual([])
    expect(Object.keys(result.data.states)).toEqual(draftTexts(result.data.draft).map((item) => item.path))
  })

  it("asks the checker to fall back to exact facts, and says when checking starts", async () => {
    const seen: unknown[] = []
    const deps = makeDeps({
      checkDraft: async (draft, _vault, _llm, options) => {
        seen.push(options)
        return checkedByAI(draft)
      },
    })
    await generateStage(deps, { vault: loadAlexVault(), job: uxJob, picks: uxPicks }, async () => void seen.push("checking"))
    expect(seen).toEqual(["checking", { jobTitle: uxJob.title, onUnavailable: "use_exact_fact", replaceRejected: true }])
  })

  it("accepts an exact fact in place of a generated sentence", async () => {
    const fact = loadAlexVault().projects[0].facts[0]
    const checkDraft = async () => ({
      clean: { tagline: "", about: [{ text: fact.text, factIds: [fact.id] }], projects: [], resumeBullets: [], note: [] },
      removed: [],
      states: { "about.0": "exact" as const },
    })
    const result = await generateStage(makeDeps({ checkDraft }), { vault: loadAlexVault(), job: uxJob, picks: uxPicks })
    expect(result.ok && result.data.draft.about[0].text).toBe(fact.text)
  })

  it("fails closed when a sentence comes back without a state", async () => {
    const checkDraft = async (draft: ReturnType<typeof draftFollowingLeads>) => ({ ...checkedByAI(draft), states: {} })
    const result = await generateStage(makeDeps({ checkDraft }), { vault: loadAlexVault(), job: uxJob, picks: uxPicks })
    expect(result).toMatchObject({ ok: false, error: { code: "check_failed" } })
  })

  it("works for a resume-only vault", async () => {
    const vault = loadResumeOnlyVault()
    const picks = vault.projects.filter((p) => p.facts.some((f) => f.confirmed)).map((p) => ({ projectId: p.id, matchedRequirementIds: [], score: 1 }))
    if (picks.length === 0) return
    const result = await generateStage(makeDeps(), { vault, job: uxJob, picks: picks.slice(0, 4) })
    expect(result.ok).toBe(true)
  })

  it("reports what the checker removed and drops a project left with no sentences", async () => {
    const checkDraft = async (draft: ReturnType<typeof draftFollowingLeads>) =>
      checkedByAI(
        { ...draft, projects: draft.projects.map((p) => (p.projectId === CANVAS_FLOW ? { ...p, sentences: [] } : p)) },
        [{ section: "project", projectId: CANVAS_FLOW, text: "Invented claim", reason: "unsupported" }],
      )
    const result = await generateStage(makeDeps({ checkDraft }), { vault: loadAlexVault(), job: uxJob, picks: uxPicks })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data.picks.map((p) => p.projectId)).toEqual([MOTION_TOKENS])
    expect(result.data.draft.projects.map((p) => p.projectId)).toEqual([MOTION_TOKENS])
    expect(result.data.removed).toHaveLength(1)
  })

  it("fails closed when the checker throws, with no output", async () => {
    const result = await generateStage(makeDeps({ checkDraft: async () => { throw new Error("down") } }), { vault: loadAlexVault(), job: uxJob, picks: uxPicks })
    expect(result).toMatchObject({ ok: false, error: { code: "check_failed" } })
    expect(result).not.toHaveProperty("data")
  })

  it("fails closed when the checker returns malformed output", async () => {
    const result = await generateStage(makeDeps({ checkDraft: (async () => ({ nope: true })) as never }), { vault: loadAlexVault(), job: uxJob, picks: uxPicks })
    expect(result).toMatchObject({ ok: false, error: { code: "check_failed" } })
  })

  it("rejects a checker that adds a sentence that was not in the draft", async () => {
    const checkDraft = async (draft: ReturnType<typeof draftFollowingLeads>) =>
      checkedByAI({ ...draft, about: [...draft.about, { text: "Invented by the checker.", factIds: [] }] })
    const result = await generateStage(makeDeps({ checkDraft }), { vault: loadAlexVault(), job: uxJob, picks: uxPicks })
    expect(result).toMatchObject({ ok: false, error: { code: "check_failed" } })
  })

  it("rejects invalid picks before calling the model", async () => {
    let called = false
    const deps = makeDeps({ rewriteForJob: async () => { called = true; throw new Error("no") } })
    const result = await generateStage(deps, { vault: unconfirmed(loadAlexVault()), job: uxJob, picks: uxPicks })
    expect(result).toMatchObject({ ok: false, error: { code: "invalid_picks" } })
    expect(called).toBe(false)
  })

  it("never runs a throwing checker to success, and does not leak the error", async () => {
    const result = await generateStage(makeDeps({ checkDraft: async () => { throw new Error(INTERNAL) } }), { vault: loadAlexVault(), job: uxJob, picks: uxPicks })
    expect(result).toMatchObject({ ok: false, error: { code: "check_failed" } })
    expect(JSON.stringify(result)).not.toContain(INTERNAL)
  })

  it("the real checker removes a number the cited fact does not support, before any output", async () => {
    const lie = "Rendering 25,000+ DOM nodes as SVG had become a bottleneck"
    const draft = {
      tagline: "",
      about: [],
      projects: [
        { projectId: CANVAS_FLOW, sentences: [{ text: lie, factIds: ["fact_cf-hard"] }, { text: "Built with WebGL and React", factIds: ["fact_cf-tech"] }] },
        { projectId: MOTION_TOKENS, sentences: [{ text: "Enforces prefers-reduced-motion: reduce across all animated primitives", factIds: ["fact_mt-reduced-motion"] }] },
      ],
      resumeBullets: [{ text: lie, factIds: ["fact_cf-hard"] }],
      note: [],
    }
    const deps = makeDeps({ llm: clientReturning(draft), checkDraft: (d, v) => getTailorDeps().checkDraft(d, v) })
    const result = await generateStage(deps, { vault: loadAlexVault(), job: uxJob, picks: uxPicks })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data.removed.filter((r) => r.reason === "number_mismatch")).toHaveLength(2)
    expect(JSON.stringify(result.data.draft)).not.toContain("25,000")
  })
})
