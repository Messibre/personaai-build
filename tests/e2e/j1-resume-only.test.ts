import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { ResumeExtraction } from "@/lib/ingest/resume"
import { mergeImport } from "@/lib/ingest/merge"
import type { ApplicationView } from "@/lib/applications/requests"
import type { ApplicationSummary } from "@/lib/schemas/application"
import { confirmFact } from "@/lib/vault/ops"
import { type Analysis, JOBS, confirmDetails, confirmedFactIds, draftSentences, finishedId, generateBody, isolatedEnv, json, openBrowser, postRequest, scriptedLLM, visibleText } from "../helpers/e2e"

const holder = vi.hoisted(() => ({ client: undefined as unknown }))
vi.mock("@/lib/llm", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/llm")>()), getLLMClient: () => holder.client }))

import { GET as listApplications } from "@/app/api/applications/route"
import { GET as readApplication } from "@/app/api/applications/[id]/route"
import { POST as importResume } from "@/app/api/import/resume/route"
import { POST as analyze } from "@/app/api/tailor/analyze/route"
import { POST as generate } from "@/app/api/tailor/generate/route"

const MARKER = "Zebrafinch"

const RESUME = [
  "Dana Ortiz",
  "Senior UX Engineer at Lumen Labs (2021 - present)",
  "- Built an accessible React design system used across all product surfaces.",
  "- Shipped keyboard navigation and screen reader support that met WCAG 2.1 AA.",
  `- Prototyped the ${MARKER} telemetry dashboard in Svelte.`,
  "Projects",
  "Beacon UI: a React component library with prefers-reduced-motion support.",
  "- Every animated component in Beacon UI respects prefers-reduced-motion.",
  `- Beacon UI ships the ${MARKER} colour theme.`,
  "Skills: React, TypeScript, Accessibility",
].join("\n")

const EXTRACTION = {
  experience: [
    {
      company: "Lumen Labs",
      title: "Senior UX Engineer",
      start: "2021",
      end: "present",
      evidence: "Senior UX Engineer at Lumen Labs",
      facts: [
        { text: "Built an accessible React design system used across all product surfaces", kind: "built", evidence: "Built an accessible React design system used across all product surfaces." },
        { text: "Shipped keyboard navigation and screen reader support that met WCAG 2.1 AA", kind: "outcome", evidence: "Shipped keyboard navigation and screen reader support that met WCAG 2.1 AA." },
        { text: `Prototyped the ${MARKER} telemetry dashboard in Svelte`, kind: "built", evidence: `Prototyped the ${MARKER} telemetry dashboard in Svelte.` },
      ],
    },
  ],
  projects: [
    {
      name: "Beacon UI",
      techs: ["React"],
      evidence: "Beacon UI: a React component library",
      facts: [
        { text: "A React component library with prefers-reduced-motion support", kind: "built", evidence: "a React component library with prefers-reduced-motion support" },
        { text: "Every animated component respects prefers-reduced-motion", kind: "decided", evidence: "Every animated component in Beacon UI respects prefers-reduced-motion" },
        { text: `Ships the ${MARKER} colour theme`, kind: "built", evidence: `Beacon UI ships the ${MARKER} colour theme.` },
      ],
    },
  ],
  skills: [{ name: "React", evidence: "React" }],
  education: [],
}

describe("J1: resume only, from empty vault to tailored output and back", () => {
  beforeEach(() => {
    isolatedEnv()
  })
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it("imports, confirms, tailors, saves the job and finds it again", async () => {
    const llm = scriptedLLM({ resume: () => JSON.stringify(EXTRACTION) })
    holder.client = llm.client

    // 1. Open a new private link.
    const browser = await openBrowser("Dana Ortiz")

    // 2. Import the resume. Every fact arrives unconfirmed, with verbatim evidence.
    const imported = await importResume(postRequest("/api/import/resume", { text: RESUME }))
    expect(imported.status).toBe(200)
    const extraction = await json<ResumeExtraction>(imported)
    expect(extraction.dropped).toBe(0)
    const importedFacts = [...extraction.experience, ...extraction.projects].flatMap((owner) => owner.facts)
    expect(importedFacts).toHaveLength(6)
    for (const fact of importedFacts) {
      expect(fact.confirmed).toBe(false)
      expect(RESUME.replace(/\s+/g, " ")).toContain(fact.evidence!.replace(/\s+/g, " "))
    }

    // 3. Merge and confirm everything except the marker facts.
    const vault = await browser.save((empty) => {
      let next = confirmDetails(mergeImport(empty, { experience: extraction.experience, projects: extraction.projects, skills: extraction.skills }))
      for (const fact of [...next.experience, ...next.projects].flatMap((owner) => owner.facts)) {
        if (!fact.text.includes(MARKER)) next = confirmFact(next, fact.id)
      }
      return next
    })
    expect(confirmedFactIds(vault).size).toBe(4)

    // 4. Analyze the UX posting.
    const analyzed = await browser.call(analyze, "POST", "/api/tailor/analyze", { postingText: JOBS.ux })
    expect(analyzed.status).toBe(200)
    const analysis = await json<Analysis>(analyzed)
    expect(analysis.job.requirements.length).toBeGreaterThanOrEqual(2)
    expect(analysis.picks.map((pick) => pick.projectId)).toEqual([vault.projects[0].id])
    expect(Array.isArray(analysis.gaps)).toBe(true)

    expect(analysis.unconfirmed.facts).toBe(2)

    // 5. Generate. The job is saved on the server, so any later visit can read it.
    const applicationId = await finishedId(await browser.call(generate, "POST", "/api/tailor/generate", generateBody(vault, analysis, JOBS.ux)))
    const read = async () => (await json<{ application: ApplicationView }>(await browser.call(readApplication, "GET", `/api/applications/${applicationId}`))).application
    const { draft, outputs: output, blocked } = await read()
    expect(blocked).toBeNull()

    for (const key of ["portfolioHtml", "resumeHtml", "resumeText", "noteText"] as const) {
      expect(output[key].length, key).toBeGreaterThan(0)
    }
    const readable = [visibleText(output.portfolioHtml), visibleText(output.resumeHtml), output.resumeText, output.noteText]
    for (const text of readable) {
      expect(text).not.toMatch(/\bundefined\b|\bnull\b|\bNaN\b|followers/i)
    }

    // Only confirmed content anywhere: the marker sits only on unconfirmed facts.
    const everything = [output.portfolioHtml, output.resumeHtml, output.resumeText, output.noteText, JSON.stringify(draft)].join("\n")
    expect(everything).not.toContain(MARKER)
    const tailorPrompts = llm.prompts.filter((p) => !(p.system ?? "").includes("extract structured career data"))
    expect(tailorPrompts.length).toBeGreaterThan(0)
    expect(tailorPrompts.map((p) => p.prompt).join("\n")).not.toContain(MARKER)
    const confirmed = confirmedFactIds(vault)
    for (const sentence of draftSentences(draft)) {
      for (const id of sentence.factIds) expect(confirmed.has(id)).toBe(true)
    }

    // 6. The job is in the list, reads back the same, and the work history itself was not touched.
    const list = await json<{ applications: ApplicationSummary[] }>(await browser.call(listApplications, "GET", "/api/applications"))
    expect(list.applications.map((item) => [item.id, item.jobTitle])).toEqual([[applicationId, analysis.job.title]])
    expect(await read()).toMatchObject({ draft, outputs: output, postingText: JOBS.ux })
    expect(await browser.vault()).toEqual(vault)
  })
})
