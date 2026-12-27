import type { Removed, SentenceState } from "@/lib/schemas/tailor"

/** Shown next to every "Confirmed by you" label. */
export const CONFIRMED_BY_YOU_LABEL = "Confirmed by you"
export const CONFIRMED_BY_YOU_MEANING = "“Confirmed by you” means you said it is true. PersonaAI did not verify it."

/** What each state means, in words a person can act on. */
export const STATE_WORDING: Record<SentenceState, string> = {
  exact: "Your own confirmed words.",
  ai: "Reworded from your confirmed facts. It passed our checks, but checks can miss things, so read it.",
  not_checked: "Not checked. The check could not run, so this cannot be published yet.",
}

export const REMOVED_WORDING: Record<Removed["reason"], string> = {
  unknown_fact: "This mentions something that is not in your confirmed facts.",
  unconfirmed_fact: "This relies on a fact you have not confirmed yet.",
  number_mismatch: "A number in this sentence does not match your confirmed facts.",
  unsupported: "Your confirmed facts do not back this sentence up.",
  changed_meaning: "This uses words from your facts but says something different.",
  ai_rejected: "The AI check said your confirmed facts do not back this sentence up.",
  ai_unavailable: "The AI check could not run, so this wording was not used.",
}
