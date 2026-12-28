import { countConfirmedQuestions, getAnswerFact } from "@/lib/questions/confirm"
import { MAX_ANSWER_CHARS, PROJECT_QUESTIONS, type AnswerDraft, type ProjectQuestion } from "@/lib/questions/questions"
import type { Project, Vault } from "@/lib/schemas/vault"
import { request } from "./request"

export async function requestDrafts(projectId: string, signal: AbortSignal): Promise<AnswerDraft[]> {
  return (await request<{ drafts: AnswerDraft[] }>("/api/questions/draft", { method: "POST", body: { projectId }, signal })).drafts
}

export const answered = (project: Project) => countConfirmedQuestions(project)
export const QUESTION_COUNT = PROJECT_QUESTIONS.length

/** The first question that has no answer yet. Null when there is none. */
export function nextQuestion(project: Project, skipped: readonly string[] = []): ProjectQuestion | null {
  return PROJECT_QUESTIONS.find((question) => !getAnswerFact(project, question.id)?.confirmed && !skipped.includes(question.id)) ?? null
}

export const projectsWithQuestions = (vault: Vault): Project[] => vault.projects.filter((project) => nextQuestion(project) !== null)

export interface AnswerInput {
  text: string
  edited: boolean
  evidence?: string
}

/** A suggestion keeps its quote only while its words are unchanged. Anything the user wrote is theirs. */
export function answerInput(text: string, draft?: AnswerDraft): AnswerInput {
  const typed = text.trim()
  const untouched = draft?.status === "drafted" && draft.evidence !== undefined && draft.text?.trim() === typed
  return untouched ? { text: typed, edited: false, evidence: draft.evidence } : { text: typed, edited: true }
}

export function canSaveAnswer(text: string, saved?: string): boolean {
  const typed = text.trim()
  return typed.length > 0 && typed.length <= MAX_ANSWER_CHARS && typed !== saved
}
