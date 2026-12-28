import { describe, expect, it } from "vitest"
import { extractPageText, fetchPageText } from "@/lib/security/page-text"
import type { SafeFetchOptions } from "@/lib/security/safe-fetch"

const isHostAllowed = (host: string) => host === "notion.so"

describe("extractPageText", () => {
  it("keeps the main text and drops scripts, styles and navigation", () => {
    const page = extractPageText(
      '<html><head><title>My &amp; page</title><meta property="og:description" content="About me"><style>.x{}</style></head><body><nav>Menu</nav><main><h1>Hi</h1><script>steal()</script><p>Real text</p></main><footer>Foot</footer></body></html>',
    )
    expect(page).toEqual({ title: "My & page", description: "About me", body: "Hi Real text" })
  })

  it("does not turn an escaped tag back into a second round of decoding", () => {
    expect(extractPageText("<body>&amp;lt;b&amp;gt;</body>").body).toBe("&lt;b&gt;")
  })
})

describe("fetchPageText", () => {
  it("passes the host rule on, so a redirect to another host is checked too", async () => {
    let seen: SafeFetchOptions = {}
    await fetchPageText("https://notion.so/page", {
      isHostAllowed,
      fetchPage: async (_url, options) => {
        seen = options
        return new Response("<body>ok</body>")
      },
    })
    expect(seen.isHostAllowed?.("notion.so")).toBe(true)
    expect(seen.isHostAllowed?.("evil.example")).toBe(false)
  })

  it("stops reading a page that is too large", async () => {
    const fetchPage = async () => new Response("x".repeat(1_000_001))
    await expect(fetchPageText("https://notion.so/page", { isHostAllowed, fetchPage })).rejects.toMatchObject({ code: "too_large" })
  })

  it("returns null for an error page", async () => {
    const fetchPage = async () => new Response("no", { status: 404 })
    expect(await fetchPageText("https://notion.so/page", { isHostAllowed, fetchPage })).toBeNull()
  })
})
