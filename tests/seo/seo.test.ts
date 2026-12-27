import { afterEach, describe, expect, it, vi } from "vitest"
import { GET as llms } from "@/app/llms.txt/route"
import manifest from "@/app/manifest"
import robots from "@/app/robots"
import sitemap from "@/app/sitemap"
import { HELP_QUESTIONS } from "@/lib/seo/faq"
import { faqData, jsonLdText, webApplicationData } from "@/lib/seo/json-ld"
import { LEGAL_FACTS, legalFacts } from "@/lib/seo/legal"
import { publicMetadata } from "@/lib/seo/metadata"
import { siteUrl } from "@/lib/seo/site"
import { PUBLIC_PATHS } from "@/lib/site/paths"

const PRIVATE = ["/start", "/open", "/vault", "/vault/review", "/jobs", "/jobs/new", "/pages", "/settings", "/tailor", "/api/vault"]
const LIVE = { NEXT_PUBLIC_SITE_URL: "https://persona.example" }

afterEach(() => vi.unstubAllEnvs())

function stubSite(env: Record<string, string>) {
  for (const name of ["NEXT_PUBLIC_SITE_URL", "VERCEL_PROJECT_PRODUCTION_URL", "VERCEL_ENV"]) vi.stubEnv(name, env[name] ?? "")
}

/** The rule crawlers use: the longest matching prefix wins. */
function allowed(path: string): boolean {
  const { rules } = robots()
  if (Array.isArray(rules)) throw new Error("expected one rule")
  const longest = (list: string | string[] | undefined) => Math.max(-1, ...[list ?? []].flat().filter((prefix) => path.startsWith(prefix)).map((prefix) => prefix.length))
  return longest(rules.allow) >= longest(rules.disallow)
}

describe("siteUrl", () => {
  it("uses the set address, then the Vercel one, then localhost", () => {
    expect(siteUrl({ NEXT_PUBLIC_SITE_URL: "https://persona.example/some/path/", VERCEL_PROJECT_PRODUCTION_URL: "x.vercel.app" })).toBe("https://persona.example")
    expect(siteUrl({ VERCEL_PROJECT_PRODUCTION_URL: "x.vercel.app" })).toBe("https://x.vercel.app")
    expect(siteUrl({})).toBe("http://localhost:3000")
  })

  it.each(["http://persona.example", "javascript:alert(1)", "persona.example", ""])("does not accept %j", (value) => {
    expect(siteUrl({ NEXT_PUBLIC_SITE_URL: value, VERCEL_PROJECT_PRODUCTION_URL: "x.vercel.app" })).toBe("https://x.vercel.app")
  })
})

describe("publicMetadata", () => {
  const input = { path: "/help", title: "Help", description: "Answers" } as const

  it("gives a canonical address, a preview card and permission to index", () => {
    const meta = publicMetadata(input, LIVE)
    expect(meta.alternates?.canonical).toBe("https://persona.example/help")
    expect(meta.robots).toEqual({ index: true, follow: true })
    expect(meta.openGraph).toMatchObject({ url: "https://persona.example/help", title: "Help", description: "Answers" })
    expect(meta.twitter).toMatchObject({ card: "summary_large_image", title: "Help" })
    expect(JSON.stringify(meta.openGraph)).toContain("https://persona.example/opengraph-image")
  })

  it("keeps a preview deployment out of search", () => {
    expect(publicMetadata(input, { ...LIVE, VERCEL_ENV: "preview" }).robots).toEqual({ index: false, follow: false })
  })

  it("adds the Google Search Console code only when it is set", () => {
    expect(publicMetadata(input, { ...LIVE, GOOGLE_SITE_VERIFICATION: "abc" }).verification).toEqual({ google: "abc" })
    expect(publicMetadata(input, LIVE)).not.toHaveProperty("verification")
  })
})

describe("files for crawlers", () => {
  it("lists exactly the public pages in the sitemap", () => {
    stubSite(LIVE)
    expect(sitemap().map((entry) => new URL(entry.url).pathname)).toEqual([...PUBLIC_PATHS])
  })

  it("allows public pages and the preview image, and refuses private ones", () => {
    stubSite(LIVE)
    for (const path of [...PUBLIC_PATHS, "/opengraph-image", "/job-match/opengraph-image"]) expect(allowed(path), path).toBe(true)
    for (const path of PRIVATE) expect(allowed(path), path).toBe(false)
  })

  it("does not point at the admin page or the old generator", () => {
    stubSite(LIVE)
    expect(JSON.stringify(robots())).not.toMatch(/admin|legacy|vercel/)
  })

  it("closes a preview deployment completely", () => {
    stubSite({ ...LIVE, VERCEL_ENV: "preview" })
    for (const path of ["/", "/help", "/vault"]) expect(allowed(path)).toBe(false)
    expect(sitemap()).toEqual([])
  })

  it("names only public pages in llms.txt", async () => {
    stubSite(LIVE)
    const text = await llms().text()
    const paths = [...text.matchAll(/\]\((.*?)\)/g)].map((match) => new URL(match[1]).pathname)
    expect(paths.sort()).toEqual([...PUBLIC_PATHS].sort())
  })

  it("has a manifest that starts on the public page", () => {
    expect(manifest()).toMatchObject({ name: "PersonaAI", start_url: "/" })
  })
})

describe("structured data", () => {
  it("cannot close the script block, and reads back unchanged", () => {
    const data = { text: "</script><script>alert(1)</script> & \u2028\u2029 <!--" }
    const text = jsonLdText(data)
    expect(text).not.toMatch(/[<>&\u2028\u2029]/)
    expect(JSON.parse(text)).toEqual(data)
  })

  it("describes a free app and claims no ratings", () => {
    const data = webApplicationData("What it does")
    expect(data).toMatchObject({ "@type": "WebApplication", description: "What it does", offers: { price: "0" } })
    expect(JSON.stringify(data)).not.toMatch(/aggregateRating|"review/i)
  })

  it("has the same questions and answers as the help page", () => {
    const { mainEntity } = faqData(HELP_QUESTIONS)
    expect(mainEntity.map((entry) => entry.name)).toEqual(HELP_QUESTIONS.map((entry) => entry.question))
    expect(mainEntity[0].acceptedAnswer.text).toContain(HELP_QUESTIONS[0].answer[0])
  })
})

describe("legalFacts", () => {
  it("reports everything as missing until the owner fills it in", () => {
    expect(legalFacts({}).every((fact) => fact.value === null)).toBe(true)
    expect(legalFacts({ OWNER_NAME: "  " }).find((fact) => fact.env === "OWNER_NAME")?.value).toBeNull()
  })

  it("uses the values the owner set", () => {
    const facts = legalFacts({ OWNER_NAME: "Sam Example", OWNER_CONTACT: "sam@site.example" })
    expect(facts.filter((fact) => fact.value !== null).map((fact) => fact.value)).toEqual(["Sam Example", "sam@site.example"])
    expect(facts).toHaveLength(LEGAL_FACTS.length)
  })
})
