import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it, vi } from "vitest"
import HelpPage, { generateMetadata as helpMeta } from "@/app/help/page"
import { generateMetadata as fitMeta } from "@/app/job-match/page"
import { generateMetadata as homeMeta } from "@/app/page"
import PrivacyPage, { generateMetadata as privacyMeta } from "@/app/privacy/page"
import { metadata as reportMeta } from "@/app/report/page"
import { Proof } from "@/components/landing/proof"
import { SampleResult } from "@/components/landing/sample-result"
import { JsonLd } from "@/components/public/json-ld"
import { HELP_QUESTIONS } from "@/lib/seo/faq"
import { LEGAL_FACTS } from "@/lib/seo/legal"
import { PUBLIC_PATHS } from "@/lib/site/paths"

const { nonce } = vi.hoisted(() => ({ nonce: "test-nonce" }))
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-nonce": nonce }) }))
vi.mock("@/components/public/json-ld", async (original) => {
  // An async component cannot be rendered to a plain string. The real one is tested by itself below.
  const real = await original<typeof import("@/components/public/json-ld")>()
  return { JsonLd: Object.assign(() => null, { real: real.JsonLd }) }
})
vi.mock("@/components/site/public-header", () => ({ PublicHeader: () => null }))

afterEach(() => vi.unstubAllEnvs())

const decode = (html: string) => html.replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&")

describe("public pages", () => {
  it("each public path has its own title, description and canonical address", () => {
    const all = [homeMeta(), fitMeta(), privacyMeta(), helpMeta()]
    expect(all.map((meta) => new URL(String(meta.alternates?.canonical)).pathname)).toEqual([...PUBLIC_PATHS])
    expect(new Set(all.map((meta) => JSON.stringify(meta.title))).size).toBe(4)
    expect(new Set(all.map((meta) => meta.description)).size).toBe(4)
    for (const meta of all) expect(meta.description?.length).toBeLessThanOrEqual(170)
  })

  it("leaves the report page out of search", () => {
    expect(reportMeta.robots).toBeUndefined()
    expect(reportMeta.alternates).toBeUndefined()
  })

  it("shows every question and answer that the structured data names", () => {
    const text = decode(renderToStaticMarkup(createElement(HelpPage)))
    for (const { question, answer } of HELP_QUESTIONS) for (const part of [question, ...answer]) expect(text).toContain(part)
  })

  it("gives the structured data the nonce of the request", async () => {
    const { real } = JsonLd as unknown as { real: (props: { data: object }) => Promise<Parameters<typeof renderToStaticMarkup>[0]> }
    const html = renderToStaticMarkup(await real({ data: { text: "</script>" } }))
    expect(html).toBe(`<script type="application/ld+json" nonce="${nonce}">{"text":"\\u003c/script\\u003e"}</script>`)
  })

  it("tells visitors what the owner has not filled in, and stops when it is filled in", () => {
    for (const { env } of LEGAL_FACTS) vi.stubEnv(env, "")
    const before = decode(renderToStaticMarkup(createElement(PrivacyPage)))
    expect(before).toContain("The owner of this site must add:")
    for (const { missing } of LEGAL_FACTS) expect(before).toContain(missing)

    for (const { env } of LEGAL_FACTS) vi.stubEnv(env, `value of ${env}`)
    const after = decode(renderToStaticMarkup(createElement(PrivacyPage)))
    expect(after).not.toContain("must add")
    expect(after).toContain("value of OWNER_NAME")
  })
})

describe("the landing sample", () => {
  const html = renderToStaticMarkup(createElement("div", null, createElement(Proof), createElement(SampleResult)))

  it("has the sentence, the fact, the removed sentence and the reason in the page without JavaScript", () => {
    const text = decode(html)
    for (const part of ["I built a canvas editor that handles 50k+", "Built a canvas editor handling 50k+", "I led a team of twelve engineers.", "No fact says this.", "invented person"]) {
      expect(text).toContain(part)
    }
    expect(html).toMatch(/<del[^>]*>I led a team of twelve engineers\.<\/del>/)
  })

  it("has nothing that a strict content policy would block", () => {
    expect(html).not.toMatch(/ style=| on[a-z]+=|<script/)
  })
})
