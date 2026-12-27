import type { GenerateRequest, UnconfirmedCounts } from "@/lib/applications/requests"
import type { ColorScheme, TemplateStyle } from "@/lib/types"
import type { JobProfile, ProjectPick } from "@/lib/schemas/job"
import type { Gap } from "@/lib/schemas/tailor"
import type { ContentSelection, TailoringPreferences } from "@/lib/schemas/tailoring-preferences"
import type { Vault } from "@/lib/schemas/vault"
import { MAX_PICKS } from "@/lib/tailor/limits"
import { reconcileSelection } from "@/lib/tailor/preferences"
import { VISIBLE_TEMPLATES } from "@/lib/templates/catalog"
import { usableVault } from "@/lib/vault/usable"

/* The new-job form: what is typed, what was found, what was chosen. All of it survives a reload in this tab. */

export interface Analysis {
  job: JobProfile
  gaps: Gap[]
  picks: ProjectPick[]
  unconfirmed: UnconfirmedCounts
}

export interface JobChoices {
  projectIds: string[]
  selection: ContentSelection
  template: TemplateStyle
  colorScheme: ColorScheme
}

export interface JobForm {
  /** The work this belongs to. Another person's work opened in the same tab must not see it. */
  vaultId: string
  postingText: string
  company: string
  analysis: Analysis | null
  choices: JobChoices | null
  /** The request that was sent. It keeps its id until it is finished, so it is never paid twice. */
  sent: GenerateRequest | null
  running: boolean
}

export const emptyForm = (vaultId: string): JobForm => ({ vaultId, postingText: "", company: "", analysis: null, choices: null, sent: null, running: false })

const FORM_KEY = "personaai.new-job"
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">

export function loadForm(vaultId: string, store: () => Store = () => window.sessionStorage): JobForm {
  try {
    const saved = JSON.parse(store().getItem(FORM_KEY) ?? "null") as JobForm | null
    if (saved?.vaultId === vaultId && typeof saved.postingText === "string") return { ...emptyForm(vaultId), ...saved }
  } catch {
    // Storage is blocked or damaged. The form then starts empty.
  }
  return emptyForm(vaultId)
}

export function saveForm(form: JobForm, store: () => Store = () => window.sessionStorage): void {
  try {
    if (form.postingText || form.company) store().setItem(FORM_KEY, JSON.stringify(form))
    else store().removeItem(FORM_KEY)
  } catch {
    // Storage is blocked. The form still works, it just does not survive a reload.
  }
}

export function clearForm(store: () => Store = () => window.sessionStorage): void {
  try {
    store().removeItem(FORM_KEY)
  } catch {
    // Storage is blocked, so nothing was kept.
  }
}

/** Everything confirmed goes in. Contacts and the GitHub link are private until the user turns them on. */
export function defaultSelection(vault: Vault): ContentSelection {
  const usable = usableVault(vault)
  return { experience: usable.experience.map((item) => item.id), education: usable.education.map((item) => item.id), contacts: [], github: false }
}

/** Starts from the last job. Projects are always chosen again, because they depend on the posting. */
export function firstChoices(vault: Vault, picks: readonly ProjectPick[]): JobChoices {
  const last = vault.tailoringPreferences
  const usable = usableVault(vault)
  const selection = last ? reconcileSelection(usable, last.selection) : defaultSelection(vault)
  const template = VISIBLE_TEMPLATES.find((entry) => entry.id === last?.template) ?? VISIBLE_TEMPLATES[0]
  return { projectIds: picks.map((pick) => pick.projectId), selection, template: template.id, colorScheme: last?.colorScheme ?? "ocean" }
}

export function toPreferences(choices: JobChoices): TailoringPreferences {
  // The posting is kept with the job itself. Here it would only be a second copy.
  return { postingText: "", company: "", selection: choices.selection, projects: [], template: choices.template, colorScheme: choices.colorScheme }
}

/** At most MAX_PICKS, in the order they were chosen. */
export function toggleProject(ids: readonly string[], id: string): string[] {
  if (ids.includes(id)) return ids.filter((item) => item !== id)
  return ids.length >= MAX_PICKS ? [...ids] : [...ids, id]
}

export function toggle(ids: readonly string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id]
}

/** Null when it can be sent, otherwise what to choose. */
export function choiceProblem(vault: Vault, choices: JobChoices): string | null {
  const usable = usableVault(vault)
  const hasJob = usable.experience.some((item) => choices.selection.experience.includes(item.id) && item.facts.length > 0)
  if (choices.projectIds.length > 0 || hasJob) return null
  return usable.projects.length > 0 ? "Choose at least one project, or a past job that has facts." : "Choose at least one past job that has facts."
}

function requestBody(form: JobForm, matchesOf: (projectId: string) => string[]): Omit<GenerateRequest, "requestId"> | null {
  if (!form.analysis || !form.choices) return null
  const { picks, job, gaps } = form.analysis
  const { projectIds, selection, template, colorScheme } = form.choices
  const company = form.company.trim()
  return {
    postingText: form.postingText,
    ...(company ? { company } : {}),
    job,
    gaps,
    picks: projectIds.map((projectId) => picks.find((pick) => pick.projectId === projectId) ?? { projectId, matchedRequirementIds: matchesOf(projectId), score: 0 }),
    selection,
    template,
    colorScheme,
  }
}

/**
 * The same choices keep the same id, so a retry finds the running task or the saved result.
 * Different choices are a different request.
 */
export function nextRequest(form: JobForm, matchesOf: (projectId: string) => string[], newId: () => string = () => crypto.randomUUID()): GenerateRequest | null {
  const body = requestBody(form, matchesOf)
  if (!body) return null
  if (form.sent) {
    const { requestId, ...sent } = form.sent
    if (JSON.stringify(sent) === JSON.stringify(body)) return { requestId, ...body }
  }
  return { requestId: newId(), ...body }
}
