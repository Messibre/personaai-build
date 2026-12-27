import { describe, expect, it } from "vitest"
import { isPublicPath, publicUrlOnly } from "@/lib/site/paths"

describe("publicUrlOnly", () => {
  it("keeps only the page name of a public page", () => {
    expect(publicUrlOnly("https://persona.example/?id=secret-value#k=secret-value")).toBe("https://persona.example/")
    expect(publicUrlOnly("https://persona.example/job-match?company=Acme")).toBe("https://persona.example/job-match")
  })

  it.each(["/vault?id=x", "/tailor", "/jobs/123", "/pages", "/settings", "/open#k=x", "/start", "/admin", "/legacy", "/report?page=1", "/anything-new"])(
    "sends nothing for %s",
    (path) => expect(publicUrlOnly(`https://persona.example${path}`)).toBeNull(),
  )

  it("sends nothing for an address it cannot read", () => expect(publicUrlOnly("not a url")).toBeNull())
  it("treats a trailing slash as the same page", () => expect(isPublicPath("/privacy/")).toBe(true))
})
