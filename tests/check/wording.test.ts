import { expect, it } from "vitest"
import { CONFIRMED_BY_YOU_MEANING, REMOVED_WORDING } from "@/lib/check/wording"
import { removedReasonSchema } from "@/lib/schemas/tailor"

it("says that a confirmation comes from the user and was not verified", () => {
  expect(CONFIRMED_BY_YOU_MEANING).toContain("you said it is true")
  expect(CONFIRMED_BY_YOU_MEANING).toContain("did not verify")
})

it("has plain words for every reason", () => {
  for (const reason of removedReasonSchema.options) expect(REMOVED_WORDING[reason]).toMatch(/\.$/)
})
