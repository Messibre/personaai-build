import { z } from "zod"
import { draftTexts } from "@/lib/applications/draft-texts"
import type { LLMClient } from "@/lib/llm/types"
import { draftSchema, type Draft } from "@/lib/schemas/draft"
import { removedSchema, sentenceStateSchema } from "@/lib/schemas/tailor"
import type { Vault } from "@/lib/schemas/vault"
import { getConfirmedFacts } from "@/lib/vault/ops"
import type { CheckedDraft, CheckOptions, TailorDeps } from "./ports"

const checkedDraftSchema = z
  .object({ clean: draftSchema, removed: z.array(removedSchema), states: z.record(z.string(), sentenceStateSchema) })
  .strict()

/**
 * Runs the fact checker and does not trust its answer blindly: it may only keep text that was already
 * there or put a cited fact in its place, and it must say how each piece was checked.
 * Null means "no usable check", and then nothing may be shown or saved.
 */
export async function runCheck(
  deps: Pick<TailorDeps, "checkDraft">,
  draft: Draft,
  vault: Vault,
  llm: LLMClient | undefined,
  options: CheckOptions,
): Promise<CheckedDraft | null> {
  let answer: ReturnType<typeof checkedDraftSchema.safeParse>
  try {
    answer = checkedDraftSchema.safeParse(await deps.checkDraft(draft, vault, llm, options))
  } catch {
    console.error("[check] the fact checker failed")
    return null
  }
  if (!answer.success) return null

  const place = (item: { section: string; projectId?: string }, text: string) => JSON.stringify([item.section, item.projectId ?? "", text])
  const written = new Set(draftTexts(draft).map((item) => place(item, item.text)))
  const facts = new Map(getConfirmedFacts(vault).map((fact) => [fact.id, fact.text]))
  const states: CheckedDraft["states"] = {}
  for (const item of draftTexts(answer.data.clean)) {
    const isFact = item.factIds.some((id) => facts.get(id) === item.text)
    const state = answer.data.states[item.path]
    if (!state || (!isFact && !written.has(place(item, item.text)))) return null
    states[item.path] = state
  }
  return { clean: answer.data.clean, removed: answer.data.removed, states }
}
