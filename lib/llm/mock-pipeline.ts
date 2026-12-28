import type { LLMGenerateRequest, LLMResult } from "./types"

/**
 * Deterministic answers for the product pipeline when LLM_PROVIDER=mock. It follows the prompts
 * literally and never invents anything, so the whole flow can run without a real model.
 */

/** Browser tests set this on globalThis (from a preload file) to script failures, delays and lies. */
export const MOCK_LLM_HOOK = Symbol.for("personaai.mock-llm")

type HookResult = LLMResult | string | undefined
type Hook = (req: LLMGenerateRequest) => HookResult | Promise<HookResult>

export async function askMockHook(req: LLMGenerateRequest): Promise<HookResult> {
  const hook = (globalThis as { [MOCK_LLM_HOOK]?: Hook })[MOCK_LLM_HOOK]
  return typeof hook === "function" ? hook(req) : undefined
}

interface ContextFact {
  id: string
  text: string
}
interface PipelineContext {
  person: { name: string }
  job: { title: string }
  projects: { projectId: string; leadFactId?: string; facts: ContextFact[] }[]
  experience: { title?: string; facts: ContextFact[] }[]
}

function sentence(fact: ContextFact) {
  return { text: fact.text, factIds: [fact.id] }
}

function answerRewrite(prompt: string): string {
  const begin = prompt.indexOf("BEGIN_CONTEXT_JSON\n")
  const end = prompt.indexOf("\nEND_CONTEXT_JSON")
  const context = JSON.parse(prompt.slice(begin + "BEGIN_CONTEXT_JSON\n".length, end)) as PipelineContext
  const projects = context.projects
    .filter((project) => project.facts.length > 0)
    .map((project) => {
      const lead = project.facts.find((fact) => fact.id === project.leadFactId) ?? project.facts[0]
      const second = project.facts.find((fact) => fact.id !== lead.id)
      return { projectId: project.projectId, sentences: [lead, ...(second ? [second] : [])].map(sentence) }
    })
  const experienceFacts = context.experience.flatMap((entry) => entry.facts)
  const opening = experienceFacts[0] ? sentence(experienceFacts[0]) : projects[0]?.sentences[0]
  return JSON.stringify({
    tagline: context.experience[0]?.title ?? context.person.name,
    about: opening ? [opening] : [],
    projects,
    resumeBullets: experienceFacts.slice(0, 8).map(sentence),
    note: projects[0]?.sentences[0] ? [projects[0].sentences[0]] : opening ? [opening] : [],
  })
}

function words(text: string): Set<string> {
  return new Set(text.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}.+#%-]*/gu)?.map((word) => word.replace(/[.-]+$/, "")) ?? [])
}

const GLUE = new Set("a an and as at by for from i in is it my of on or that the this to was were with which who has have had been".split(" "))

/** Stricter than a real model: every meaningful word must be in the cited facts. */
function answerEntailment(prompt: string): string {
  const results: { index: number; supported: boolean }[] = []
  const pattern = /<sentence index="(\d+)">([\s\S]*?)<\/sentence>\s*<facts>([\s\S]*?)<\/facts>/g
  for (const match of prompt.matchAll(pattern)) {
    const known = words(match[3].replace(/<\/?fact>/g, " "))
    const supported = [...words(match[2])].every((word) => GLUE.has(word) || known.has(word))
    results.push({ index: Number(match[1]), supported })
  }
  return JSON.stringify({ results })
}

const SECTION = /^(summary|work experience|experience|education|skills|projects)\b/i
const DATES = /\b((?:[A-Z][a-z]{2,8} )?\d{4})\s*[–-]\s*((?:[A-Z][a-z]{2,8} )?\d{4}|Present)\b/

/** Reads the simple "Company / Title | dates / bullets" layout used by the invented people in fixtures/. */
function answerResume(prompt: string): string {
  const body = prompt.match(/BEGIN RESUME [^\n]*\n([\s\S]*)\nEND RESUME/)?.[1] ?? ""
  const lines = body.split("\n").map((line) => line.trim()).filter(Boolean)
  const experience: { company: string; title: string; start?: string; end?: string; evidence: string; facts: unknown[] }[] = []
  const education: { institution: string; degree?: string; start?: string; end?: string; evidence: string }[] = []
  const skills: { name: string; evidence: string }[] = []
  let section = ""

  lines.forEach((line, index) => {
    if (SECTION.test(line) && line.length < 30) {
      section = line.toLowerCase().includes("experience") ? "experience" : line.toLowerCase()
      return
    }
    const bullet = line.match(/^[•*-]\s*(.+)$/)?.[1]
    const [head, tail] = line.split("|").map((part) => part.trim())
    const dates = tail?.match(DATES)
    if (section === "experience" && bullet) {
      const current = experience.at(-1)
      current?.facts.push({ text: bullet, kind: /\d/.test(bullet) ? "metric" : "built", evidence: bullet })
    } else if (section === "experience" && dates) {
      const company = lines[index - 1].split("—")[0].trim()
      experience.push({ company, title: head, start: dates[1], end: dates[2], evidence: line, facts: [] })
    } else if (section === "education" && dates) {
      education.push({ institution: lines[index - 1], degree: head, start: dates[1], end: dates[2], evidence: line })
    } else if (section === "skills") {
      const list = (bullet ?? line).replace(/^[^:]*:\s*/, "")
      for (const name of list.split(",").map((part) => part.trim()).filter(Boolean)) skills.push({ name, evidence: name })
    }
  })
  return JSON.stringify({ name: lines[0] ?? "", experience, projects: [], skills, education })
}

function answerQuestions(prompt: string): string {
  const readme = prompt.match(/README:\n([\s\S]*?)\nCOMMITS:/)?.[1] ?? ""
  const quote = readme.split("\n").map((line) => line.trim()).find((line) => /^[A-Z][^#<>`]{30,200}\.$/.test(line))
  return JSON.stringify({
    answers: [
      quote
        ? { questionId: "hard", status: "drafted", text: quote, evidence: quote }
        : { questionId: "hard", status: "needs_user", followUp: "What was the hardest part to get right?" },
      { questionId: "decided", status: "needs_user", followUp: "Which choice would you defend in an interview?" },
      { questionId: "happened", status: "needs_user", followUp: "What changed after it was finished?" },
    ],
  })
}

/** Returns undefined when the request does not belong to the product pipeline. */
export function answerPipeline(req: LLMGenerateRequest): string | undefined {
  const system = req.system ?? ""
  if (system.includes("extract structured career data")) return answerResume(req.prompt)
  if (system.includes("answer three questions")) return answerQuestions(req.prompt)
  if (system.includes("strict fact checker")) return answerEntailment(req.prompt)
  if (req.prompt.includes("BEGIN_CONTEXT_JSON")) return answerRewrite(req.prompt)
  return undefined
}
