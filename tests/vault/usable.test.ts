import { describe, expect, it } from "vitest"
import { checkDraft } from "@/lib/check/check-draft"
import { detectGaps } from "@/lib/job/gaps"
import { pickProjects } from "@/lib/job/pick"
import type { LLMClient } from "@/lib/llm/types"
import { buildNote } from "@/lib/outputs/note"
import { buildResumeHtml, buildResumeModel, buildResumePlainText } from "@/lib/outputs/resume"
import { rewriteForJob } from "@/lib/rewrite/rewrite"
import { buildTemplateData } from "@/lib/rewrite/to-template"
import type { Draft } from "@/lib/schemas/draft"
import type { JobProfile } from "@/lib/schemas/job"
import { vaultSchema, type Vault } from "@/lib/schemas/vault"
import { buildPortfolioHtml } from "@/lib/templates"
import { createEmptyVault } from "@/lib/vault/ops"
import {
  MAX_SKILLS_PER_ITEM,
  UNCONFIRMED_NAME,
  confirmedSummary,
  fixItem,
  keepItem,
  nameNeedsConfirm,
  removeItem,
  reviewItems,
  usableVault,
  type ReviewItem,
} from "@/lib/vault/usable"
import { loadAlexVault } from "./helpers"

/** Every field an import can fill, unconfirmed, each with its own marker word. */
const MARKERS = {
  name: "Zzname",
  projectTech: "Zztech",
  projectLanguage: "Zzlanguage",
  projectFact: "Zzprojectfact",
  hiddenProject: "Zzhiddenproject",
  hiddenProjectFact: "Zzhiddenfact",
  readme: "Zzreadme",
  company: "Zzcompany",
  title: "Zztitle",
  start: "Zzstart",
  end: "Zzend",
  headerFact: "Zzheaderfact",
  confirmedFactUnderHeader: "Zzunderheader",
  institution: "Zzinstitution",
  degree: "Zzdegree",
  skill: "Zzskill",
  application: "Zzapplication",
}
const STARS = 987_654

function markedVault(): Vault {
  const base = createEmptyVault("x")
  const fact = (id: string, text: string, confirmed: boolean) => ({ id, text, kind: "built" as const, source: "resume" as const, confirmed })
  return vaultSchema.parse({
    ...base,
    person: { name: MARKERS.name, nameConfirmed: false, links: [] },
    projects: [
      {
        id: "p1",
        name: "kite-map",
        techs: [MARKERS.projectTech],
        primaryLanguage: MARKERS.projectLanguage,
        stats: { stars: STARS, forks: STARS },
        facts: [fact("ok", "Built a kite map with React", true), fact("no", MARKERS.projectFact, false)],
        sourceSnapshot: { readme: MARKERS.readme, fetchedAt: base.createdAt },
      },
      { id: "p2", name: MARKERS.hiddenProject, techs: [], facts: [fact("no2", MARKERS.hiddenProjectFact, false)] },
    ],
    experience: [
      {
        id: "e1",
        company: MARKERS.company,
        title: MARKERS.title,
        start: MARKERS.start,
        end: MARKERS.end,
        facts: [fact("no3", MARKERS.headerFact, false), fact("ok2", MARKERS.confirmedFactUnderHeader, true)],
      },
    ],
    education: [{ id: "s1", institution: MARKERS.institution, degree: MARKERS.degree }],
    skills: [{ name: MARKERS.skill, source: "resume", confirmed: false }],
    applications: [{ id: "a1", createdAt: base.createdAt, jobTitle: MARKERS.application, jobTextHash: "0".repeat(64) }],
  })
}

const job: JobProfile = {
  title: "Map Engineer",
  requirements: [
    { id: "r1", label: "React", level: "must", keywords: ["react"] },
    ...Object.values(MARKERS).map((marker) => ({ id: marker, label: `Needs ${marker.slice(2)}`, level: "nice" as const, keywords: [marker] })),
  ],
  topThree: ["React"],
}
const picks = [{ projectId: "p1", matchedRequirementIds: [], score: 1 }, { projectId: "p2", matchedRequirementIds: [], score: 1 }]
const draft: Draft = {
  tagline: "",
  about: [{ text: "Built a kite map with React", factIds: ["ok"] }],
  projects: [{ projectId: "p1", sentences: [{ text: "I built a map with React", factIds: ["ok"] }] }],
  resumeBullets: [],
  note: [{ text: "Built a kite map with React", factIds: ["ok"] }],
}

function recorder(): { client: LLMClient; text: () => string } {
  const seen: string[] = []
  return {
    client: {
      generate: async (request) => {
        seen.push(`${request.system ?? ""}\n${request.prompt}`)
        return { ok: true, text: "{}" }
      },
    },
    text: () => seen.join("\n"),
  }
}

type Path = (vault: Vault) => string | Promise<string>
const resumeModel = (vault: Vault) => buildResumeModel({ vault, draft, job, picks })
const templateData = (vault: Vault) =>
  buildTemplateData({
    vault,
    draft,
    picks,
    config: { template: "bold-portrait", colorScheme: "ocean", sections: ["about", "skills", "projects", "experience", "education", "github-stats", "contact"], socialLinks: {} },
  })

const PATHS: [string, Path][] = [
  ["usableVault", (vault) => JSON.stringify(usableVault(vault))],
  ["the rewrite prompt", async (vault) => {
    const { client, text } = recorder()
    await rewriteForJob(client, { vault, job: { ...job, requirements: [job.requirements[0]] }, picks })
    return text()
  }],
  ["the check prompt", async (vault) => {
    const { client, text } = recorder()
    await checkDraft({ ...draft, tagline: "Map Engineer with React" }, vault, client, { jobTitle: "Map Engineer" })
    return text()
  }],
  ["the resume page", (vault) => buildResumeHtml(resumeModel(vault))],
  ["the resume text", (vault) => buildResumePlainText(resumeModel(vault))],
  ["the note", (vault) => buildNote({ vault, draft, job }).text],
  ["template data", (vault) => JSON.stringify(templateData(vault))],
  ["the portfolio page", (vault) => buildPortfolioHtml(templateData(vault))],
  ["picks", (vault) => JSON.stringify(pickProjects(job, vault, { max: 4 }).filter((pick) => pick.projectId !== "p1" || pick.matchedRequirementIds.some((id) => id !== "r1")))],
]

describe("nothing unconfirmed reaches a prompt or an output", () => {
  it.each(PATHS)("%s", async (_name, run) => {
    const text = await run(markedVault())
    expect(text.length).toBeGreaterThan(0)
    for (const marker of Object.values(MARKERS)) expect(text).not.toContain(marker)
    expect(text).not.toContain(String(STARS))
  })

  it("is not explained by empty output: the same fields do show once confirmed", async () => {
    const vault = reviewItems(markedVault()).reduce((next, item) => keepItem(next, item), markedVault())
    const all = `${buildResumeHtml(resumeModel(vault))}${JSON.stringify(templateData(vault))}`
    for (const marker of [MARKERS.name, MARKERS.company, MARKERS.title, MARKERS.institution, MARKERS.degree, MARKERS.skill, MARKERS.projectTech]) {
      expect(all).toContain(marker)
    }
  })

  it("does not count unconfirmed things as covering what a job asks for", () => {
    const gaps = detectGaps(job, markedVault()).map((gap) => gap.requirementId)
    expect(gaps).toEqual(expect.arrayContaining(Object.values(MARKERS)))
    expect(gaps).not.toContain("r1")
  })
})

describe("usableVault", () => {
  it("gives a valid vault, does not change its input and can be repeated", () => {
    const vault = markedVault()
    const before = structuredClone(vault)
    const usable = usableVault(vault)
    expect(vault).toEqual(before)
    expect(vaultSchema.safeParse(usable).success).toBe(true)
    expect(usableVault(usable)).toEqual(usable)
  })

  it("puts a plain marker in place of a name nobody confirmed", () => {
    expect(nameNeedsConfirm(markedVault())).toBe(true)
    expect(usableVault(markedVault()).person.name).toBe(UNCONFIRMED_NAME)
    expect(nameNeedsConfirm(createEmptyVault("New vault"))).toBe(true)
  })

  it("keeps the name of an older vault, whose owner typed it", () => {
    expect(nameNeedsConfirm(loadAlexVault())).toBe(false)
    expect(usableVault(loadAlexVault()).person.name).toBe("Alex Chen")
  })
})

const find = (vault: Vault, id: string): ReviewItem => {
  const item = reviewItems(vault).find((candidate) => candidate.id === id)
  if (!item) throw new Error(`no item ${id}`)
  return item
}

describe("review queue", () => {
  it("has one entry for each unconfirmed thing, and ids that do not change", () => {
    const ids = reviewItems(markedVault()).map((item) => item.id)
    expect(ids).toEqual(["name", "details:p1", "fact:no", "fact:no2", "experience:e1", "fact:no3", "education:s1", `skills:${MARKERS.skill.toLowerCase()}`])
    expect(new Set(ids).size).toBe(ids.length)
    expect(reviewItems(markedVault()).map((item) => item.id)).toEqual(ids)
  })

  it("shows everything a yes confirms", () => {
    expect(find(markedVault(), "details:p1").text).toMatch(new RegExp(`${MARKERS.projectLanguage}.*${MARKERS.projectTech}.*${STARS}`))
    expect(find(markedVault(), "experience:e1").text).toBe(`${MARKERS.title} at ${MARKERS.company} (${MARKERS.start} to ${MARKERS.end})`)
  })

  it("keeping every item empties the queue and confirms nothing else", () => {
    let vault = markedVault()
    const total = reviewItems(vault).length
    for (let left = total; left > 0; left -= 1) {
      const next = keepItem(vault, reviewItems(vault)[0])
      expect(reviewItems(next)).toHaveLength(left - 1)
      vault = next
    }
    expect(confirmedSummary(vault)).toEqual({ name: true, projects: 2, experience: 1, education: 1, skills: 1, facts: 5, toReview: 0 })
  })

  it("removing every item leaves nothing unconfirmed behind", () => {
    let vault = markedVault()
    for (const item of reviewItems(vault)) if (reviewItems(vault).some((left) => left.id === item.id)) vault = removeItem(vault, item)
    expect(vault.experience).toEqual([])
    expect(vault.education).toEqual([])
    expect(vault.projects[0]).toMatchObject({ techs: [], facts: [{ id: "ok" }] })
    expect(reviewItems(vault).map((item) => item.id)).toEqual(["name"])
    expect(() => keepItem(vault, find(vault, "name"))).toThrow()
  })

  it("saves the user's own version", () => {
    let vault = markedVault()
    vault = fixItem(vault, find(vault, "name"), { kind: "name", name: "Robin Vale" })
    vault = fixItem(vault, find(vault, "details:p1"), { kind: "project_details", techs: ["React"] })
    vault = fixItem(vault, find(vault, "experience:e1"), { kind: "experience", company: "Fern Labs", title: "Engineer" })
    vault = fixItem(vault, find(vault, "education:s1"), { kind: "education", institution: "Westmere" })
    vault = fixItem(vault, find(vault, "fact:no"), { kind: "fact", text: "Drew the kites" })
    expect(nameNeedsConfirm(vault)).toBe(false)
    expect(vault.projects[0]).toMatchObject({ techs: ["React"], detailsConfirmed: true })
    expect(vault.projects[0].stats).toBeUndefined()
    expect(vault.experience[0]).toMatchObject({ company: "Fern Labs", title: "Engineer", confirmed: true })
    expect(vault.experience[0].start).toBeUndefined()
    expect(vault.education[0]).toMatchObject({ institution: "Westmere", confirmed: true })
    expect(vault.projects[0].facts[1]).toMatchObject({ text: "Drew the kites", source: "user", confirmed: true })
    expect(vaultSchema.safeParse(vault).success).toBe(true)
  })

  it("offers skills in small groups, and removes the ones that are left out of a fix", () => {
    const vault = createEmptyVault("Robin")
    vault.skills = Array.from({ length: 14 }, (_, index) => ({ name: `Skill ${index}`, source: "resume", confirmed: false }))
    const items = reviewItems(vault)
    expect(items.length).toBeGreaterThan(1)
    for (const item of items) expect(item.value.kind === "skills" && item.value.names.length <= MAX_SKILLS_PER_ITEM).toBe(true)
    const fixed = fixItem(vault, items[0], { kind: "skills", names: ["Skill 0", "Sewing"] })
    expect(fixed.skills.filter((skill) => skill.confirmed).map((skill) => skill.name)).toEqual(["Skill 0", "Sewing"])
    expect(fixed.skills).toHaveLength(14 - MAX_SKILLS_PER_ITEM + 2)
  })

  it("refuses to confirm something that changed since the user read it", () => {
    const vault = markedVault()
    const item = find(vault, "fact:no")
    vault.projects[0].facts[1].text = "Something else"
    expect(() => keepItem(vault, item)).toThrow(/changed/)
  })
})
