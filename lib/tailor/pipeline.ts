import { llmProblemText, type LLMProblemCode } from "@/lib/api/llm-problem"
import type { Draft } from "@/lib/schemas/draft"
import type { JobProfile, ProjectPick } from "@/lib/schemas/job"
import type { Gap, Removed } from "@/lib/schemas/tailor"
import type { Vault } from "@/lib/schemas/vault"
import { runCheck } from "./checked"
import { MAX_PICKS, POSTING_LIMITS } from "./limits"
import type { CheckedDraft, TailorDeps } from "./ports"

export { MAX_PICKS, POSTING_LIMITS }

export type TailorErrorCode =
  | "too_short"
  | "too_long"
  | "vault_empty"
  | "invalid_picks"
  | "analyze_failed"
  | "rewrite_failed"
  | "check_failed"
  | LLMProblemCode
  | "unavailable"

export interface TailorError {
  code: TailorErrorCode
  message: string
}

export type StageResult<T> = { ok: true; data: T } | { ok: false; error: TailorError }

function fail<T>(code: TailorErrorCode, message: string): StageResult<T> {
  return { ok: false, error: { code, message } }
}

const UNAVAILABLE_MESSAGE = "This step is not available yet. Please try again later."

export function hasConfirmedFacts(project: Vault["projects"][number]): boolean {
  return project.facts.some((fact) => fact.confirmed)
}

function hasConfirmedExperience(vault: Vault): boolean {
  return vault.experience.some((item) => item.facts.some((fact) => fact.confirmed))
}

function vaultWithEligibleProjects(vault: Vault): Vault {
  return { ...vault, projects: vault.projects.filter(hasConfirmedFacts) }
}

export function checkPosting(postingText: string): TailorError | null {
  const length = postingText.trim().length
  if (length < POSTING_LIMITS.min) {
    return { code: "too_short", message: `The job posting is too short. Paste at least ${POSTING_LIMITS.min} characters.` }
  }
  if (length > POSTING_LIMITS.max) {
    return { code: "too_long", message: `The job posting is too long. Keep it under ${POSTING_LIMITS.max.toLocaleString("en-US")} characters.` }
  }
  return null
}

/* ---------- analyze ---------- */

export interface AnalyzeInput {
  /** Already reduced to what the user confirmed. */
  vault: Vault
  postingText: string
}

export interface AnalyzeOutput {
  job: JobProfile
  gaps: Gap[]
  picks: ProjectPick[]
}

export async function analyzeStage(deps: TailorDeps, input: AnalyzeInput): Promise<StageResult<AnalyzeOutput>> {
  const postingText = input.postingText.trim()
  const postingProblem = checkPosting(postingText)
  if (postingProblem) return { ok: false, error: postingProblem }

  const eligible = vaultWithEligibleProjects(input.vault)
  if (eligible.projects.length === 0 && !hasConfirmedExperience(eligible)) return vaultEmpty()

  try {
    const analysis = await deps.analyzeJob(deps.llm, postingText)
    if (!analysis.ok) return fail("analyze_failed", "I could not read that job posting. Try again, or paste a cleaner copy.")

    const gaps = deps.detectGaps(analysis.data, input.vault)
    const eligibleIds = new Set(eligible.projects.map((project) => project.id))
    const seen = new Set<string>()
    const picks = deps
      .pickProjects(analysis.data, eligible, { max: MAX_PICKS })
      .filter((pick) => {
        if (!eligibleIds.has(pick.projectId) || seen.has(pick.projectId)) return false
        seen.add(pick.projectId)
        return true
      })
      .slice(0, MAX_PICKS)

    if (picks.length === 0 && !hasConfirmedExperience(eligible)) return vaultEmpty()
    return { ok: true, data: { job: analysis.data, gaps, picks } }
  } catch {
    return fail("unavailable", UNAVAILABLE_MESSAGE)
  }
}

function vaultEmpty<T>(): StageResult<T> {
  return fail(
    "vault_empty",
    "None of your projects or jobs has a confirmed fact yet. Confirm some in My work, then come back.",
  )
}

/* ---------- generate ---------- */

export function validatePicks(vault: Vault, picks: ProjectPick[]): string | null {
  if (picks.length === 0 && !hasConfirmedExperience(vault)) return "Include a project or experience with confirmed facts."
  if (picks.length > MAX_PICKS) return `Choose no more than ${MAX_PICKS} projects.`
  const ids = picks.map((pick) => pick.projectId)
  if (new Set(ids).size !== ids.length) return "Each project can only be chosen once."
  const known = new Map(vault.projects.map((project) => [project.id, project]))
  for (const id of ids) {
    const project = known.get(id)
    if (!project) return "One of the chosen projects is not in your vault."
    if (!hasConfirmedFacts(project)) return "One of the chosen projects has no confirmed facts."
  }
  return null
}

export interface GenerateInput {
  /** Already reduced to what the user chose and confirmed. */
  vault: Vault
  job: JobProfile
  picks: ProjectPick[]
}

export interface GenerateOutput extends Omit<CheckedDraft, "clean"> {
  draft: Draft
  picks: ProjectPick[]
}

/** Writes and checks the text. It never returns text that was not checked. */
export async function generateStage(
  deps: TailorDeps,
  input: GenerateInput,
  onChecking: () => Promise<void> = async () => undefined,
): Promise<StageResult<GenerateOutput>> {
  const pickProblem = validatePicks(input.vault, input.picks)
  if (pickProblem) return fail("invalid_picks", pickProblem)

  let rewritten: Draft
  try {
    const rewrite = await deps.rewriteForJob(deps.llm, { vault: input.vault, job: input.job, picks: input.picks })
    if (!rewrite.ok) {
      const kind = rewrite.error.kind === "llm" ? `llm:${rewrite.error.error.kind}` : rewrite.error.kind
      console.error(`[tailor] rewrite failed (${kind})`)
      if (rewrite.error.kind === "llm") {
        const { code, message } = llmProblemText(rewrite.error.error)
        return fail(code, message)
      }
      return fail("rewrite_failed", "We could not write the text for this job. Please try again.")
    }
    rewritten = rewrite.draft
  } catch {
    return fail("unavailable", UNAVAILABLE_MESSAGE)
  }

  await onChecking()
  const checked = await runCheck(deps, rewritten, input.vault, deps.llm, { jobTitle: input.job.title, onUnavailable: "use_exact_fact", replaceRejected: true })
  if (!checked) return fail("check_failed", "The fact check could not finish, so nothing was made. Please try again.")

  const draft: Draft = { ...checked.clean, projects: checked.clean.projects.filter((project) => project.sentences.length > 0) }
  const survivingIds = new Set(draft.projects.map((project) => project.projectId))

  const removed: Removed[] = [...checked.removed]
  for (const { projectId } of input.picks) {
    if (survivingIds.has(projectId) || removed.some((entry) => entry.section === "project" && entry.projectId === projectId)) continue
    const name = input.vault.projects.find((project) => project.id === projectId)?.name ?? "A project"
    removed.push({ section: "project", projectId, text: `${name}: no sentence could be backed by your confirmed facts.`, reason: "unsupported" })
  }

  return {
    ok: true,
    data: { draft, picks: input.picks.filter((pick) => survivingIds.has(pick.projectId)), removed, states: checked.states },
  }
}
