import type { LLMClient } from "@/lib/llm/types"
import type { RewriteInput, RewriteResult } from "@/lib/rewrite/rewrite"
import type { Draft } from "@/lib/schemas/draft"
import type { JobProfile, ProjectPick } from "@/lib/schemas/job"
import type { CheckResult, Gap, SentenceState } from "@/lib/schemas/tailor"
import type { Vault } from "@/lib/schemas/vault"

export type AnalyzeJobResult = { ok: true; data: JobProfile } | { ok: false; error: string }

export interface CheckOptions {
  /** The target job title. Only the tagline may repeat it. */
  jobTitle?: string
  /** What to do with text that needs the AI check when that check cannot run. */
  onUnavailable?: "use_exact_fact" | "mark"
  /** Show the user's exact fact in place of a sentence that failed the check. */
  replaceRejected?: boolean
}

/** Every piece of text in `clean` has a state. Keys are sentence paths, see `sentencePath`. */
export interface CheckedDraft extends CheckResult {
  states: Record<string, SentenceState>
}

export interface TailorDeps {
  llm: LLMClient
  analyzeJob(llm: LLMClient, postingText: string): Promise<AnalyzeJobResult>
  detectGaps(job: JobProfile, vault: Vault): Gap[]
  pickProjects(job: JobProfile, vault: Vault, opts: { max: number }): ProjectPick[]
  checkDraft(draft: Draft, vault: Vault, llm?: LLMClient, options?: CheckOptions): Promise<CheckedDraft>
  rewriteForJob(llm: LLMClient, input: RewriteInput): Promise<RewriteResult>
  now(): Date
}
