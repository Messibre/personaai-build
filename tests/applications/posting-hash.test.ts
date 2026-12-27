import { describe, expect, it } from "vitest"
import { postingHash } from "@/lib/applications/posting-hash"

describe("postingHash", () => {
  it("is the SHA-256 used by jobs saved before this version", () => {
    expect(postingHash("hello")).toBe("2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824")
  })
  it("ignores case and spaces, and differs for other text", () => {
    expect(postingHash("Hello   World")).toBe(postingHash("hello\nworld "))
    expect(postingHash("job a")).not.toBe(postingHash("job b"))
  })
})
