import { describe, expect, it } from "vitest"
import { answered, answerInput, canSaveAnswer, nextQuestion, projectsWithQuestions } from "@/lib/client/questions"
import { confirmAnswer } from "@/lib/questions/confirm"
import type { AnswerDraft } from "@/lib/questions/questions"
import { makeVault } from "../questions/helpers"

const EVIDENCE = "SVG could not keep up with 10,000 nodes"
const TEXT = "SVG could not keep up with 10,000 nodes."
const drafted: AnswerDraft = { questionId: "hard", status: "drafted", text: TEXT, evidence: EVIDENCE }

describe("answerInput", () => {
  it("keeps the quote while the suggestion is unchanged", () => {
    expect(answerInput(` ${TEXT} `, drafted)).toEqual({ text: TEXT, edited: false, evidence: EVIDENCE })
  })
  it("makes changed words the user's own, without the quote", () => {
    expect(answerInput(`${TEXT} It was painful.`, drafted)).toEqual({ text: `${TEXT} It was painful.`, edited: true })
  })
  it("treats an answer without a suggestion as the user's own", () => {
    expect(answerInput("Canvas was too slow.", { questionId: "decided", status: "needs_user", followUp: "Why?" })).toEqual({ text: "Canvas was too slow.", edited: true })
    expect(answerInput("Typed.")).toEqual({ text: "Typed.", edited: true })
  })
})

it("cannot save an empty, too long or unchanged answer", () => {
  expect([" ", "x".repeat(501)].map((text) => canSaveAnswer(text))).toEqual([false, false])
  expect(canSaveAnswer("Same", "Same")).toBe(false)
  expect(canSaveAnswer("New", "Same")).toBe(true)
})

it("asks the open questions one after the other, and counts only saved answers", () => {
  const vault = makeVault()
  const [project] = vault.projects
  expect(nextQuestion(project)?.id).toBe("hard")
  expect(nextQuestion(project, ["hard"])?.id).toBe("decided")
  const next = confirmAnswer(vault, project.id, "hard", answerInput(TEXT, drafted))
  expect(answered(next.projects[0])).toBe(1)
  expect(nextQuestion(next.projects[0])?.id).toBe("decided")
  expect(nextQuestion(next.projects[0], ["decided", "happened"])).toBeNull()
  expect(projectsWithQuestions(next)).toHaveLength(1)
})
