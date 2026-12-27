import fs from "node:fs"
import { z } from "zod"
import type { LLMClient } from "@/lib/llm/types"
import type { Draft } from "@/lib/schemas/draft"
import { factKindSchema, type Fact, type Vault } from "@/lib/schemas/vault"
import { createEmptyVault } from "@/lib/vault/ops"

/**
 * Measures the code checks alone: the pretend AI approves every sentence it is asked about, which is the
 * worst a broken or tricked model can do. It says nothing about how good a real model is.
 */

const factInput = z.union([z.string(), z.object({ text: z.string(), kind: factKindSchema.optional() })])

const LABELS: Record<string, boolean> = { true: true, false: false, supported: true, unsupported: false }

export const evalCaseSchema = z.object({
  id: z.coerce.string().optional(),
  facts: z.array(factInput).min(1),
  sentence: z.string().min(1),
  label: z.union([z.boolean(), z.enum(["true", "false", "supported", "unsupported"]).transform((label) => LABELS[label])]),
  kind: z.string().default("other"),
  /** Who and what the facts belong to. With a title and company the facts sit under a confirmed job, else under a project. */
  name: z.string().optional(),
  project: z.string().optional(),
  title: z.string().optional(),
  company: z.string().optional(),
  tagline: z.boolean().optional(),
  jobTitle: z.string().optional(),
})
export type EvalCase = z.infer<typeof evalCaseSchema>

/** Reads a set: either a list of cases, or an object with a `cases` list. */
export function loadCases(file: string): EvalCase[] {
  const raw: unknown = JSON.parse(fs.readFileSync(file, "utf8"))
  const wrapped = z.object({ cases: z.array(z.unknown()) }).safeParse(raw)
  return z.array(evalCaseSchema).parse(wrapped.success ? wrapped.data.cases : raw)
}

/** Approves everything. It reads the prompt only to learn which numbers it was asked about. */
export const approvesEverything: LLMClient = {
  async generate(request) {
    const indexes = [...request.prompt.matchAll(/<sentence index="(\d+)">/g)].map((match) => Number(match[1]))
    return { ok: true, text: JSON.stringify({ results: indexes.map((index) => ({ index, supported: true })) }) }
  },
}

type Check = (draft: Draft, vault: Vault, llm?: LLMClient, options?: { jobTitle?: string }) => Promise<{ clean: Draft }>

export async function keeps(item: EvalCase, check: Check): Promise<boolean> {
  const facts = item.facts.map((entry, index): Fact => {
    const fact = typeof entry === "string" ? { text: entry } : entry
    return { id: `fact_${index}`, kind: "built", source: "user", confirmed: true, ...fact }
  })
  const vault = createEmptyVault(item.name ?? "Robin Example")
  if (item.title && item.company) vault.experience.push({ id: "owner", title: item.title, company: item.company, confirmed: true, facts })
  else vault.projects.push({ id: "owner", name: item.project ?? "sample-project", techs: [], facts })

  const sentence = { text: item.sentence, factIds: facts.map((fact) => fact.id) }
  const draft: Draft = { tagline: item.tagline ? item.sentence : "", about: item.tagline ? [] : [sentence], projects: [], resumeBullets: [], note: [] }
  const { clean } = await check(draft, vault, approvesEverything, item.jobTitle ? { jobTitle: item.jobTitle } : {})
  return item.tagline ? clean.tagline === item.sentence : clean.about.some((entry) => entry.text === item.sentence)
}

export interface EvalReport {
  trueCount: number
  falseCount: number
  /** False sentences that were kept. */
  falseAccepts: EvalCase[]
  /** True sentences that were not kept as written. In the product the user's exact fact is shown instead. */
  falseRejects: EvalCase[]
}

export async function runEval(cases: readonly EvalCase[], check: Check): Promise<EvalReport> {
  const kept = await Promise.all(cases.map((item) => keeps(item, check)))
  return {
    trueCount: cases.filter((item) => item.label).length,
    falseCount: cases.filter((item) => !item.label).length,
    falseAccepts: cases.filter((item, index) => !item.label && kept[index]),
    falseRejects: cases.filter((item, index) => item.label && !kept[index]),
  }
}

const share = (part: number, whole: number) => `${part} of ${whole} (${whole === 0 ? 0 : ((part / whole) * 100).toFixed(1)}%)`

export function formatReport(report: EvalReport, listCases = false): string {
  const list = (cases: readonly EvalCase[]) => (listCases ? cases.map((item) => `\n  - [${item.kind}] ${item.sentence}`).join("") : "")
  return [
    `False sentences kept: ${share(report.falseAccepts.length, report.falseCount)}${list(report.falseAccepts)}`,
    `True sentences rejected: ${share(report.falseRejects.length, report.trueCount)}${list(report.falseRejects)}`,
  ].join("\n")
}
