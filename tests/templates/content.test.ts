import { describe, expect, it } from "vitest"
import { buildPortfolioHtml, TEMPLATE_CATALOG, VISIBLE_TEMPLATES } from "../../lib/templates"
import type { TemplateData } from "../../lib/templates/shared/types"
import { TEMPLATE_OPTIONS } from "../../lib/types"
import { ALL_SECTIONS, TEMPLATES, stripScriptsAndStyles, textContent } from "./helpers"

const EMPTY: TemplateData = {
  profile: { username: "", name: "Alex Doe", bio: null, avatar_url: "", followers: 0, following: 0, public_repos: 0, html_url: "", location: null, blog: null, company: null },
  repos: [],
  resumeText: null,
  notionContent: null,
  photoUrl: null,
  aiBio: null,
  config: { template: "minimal-clean", colorScheme: "ocean", sections: ALL_SECTIONS, socialLinks: {} },
}

const FULL: TemplateData = {
  ...EMPTY,
  heroTagline: "Builds maps",
  aiBio: "Works on maps.",
  aiProjects: [{ name: "atlas", url: "https://github.com/alex/atlas", language: "Go", description: "Keeps __init__ and `code` and\n# all lines.", stars: 12, forks: 3 }],
  repos: [{ name: "atlas", description: null, language: "Go", stargazers_count: 12, forks_count: 3, html_url: "#", fork: false, topics: ["go", "SQL"], homepage: null }],
  experience: [
    { title: "Engineer", company: "Mapco", start: "2020-01", end: "2022-07", facts: ["Drew maps", "Fixed maps"] },
    { title: "Lead", company: "Newco", start: "2022-08", facts: [] },
  ],
  education: [{ institution: "Some School", degree: "Maths", start: "2013", end: "2017" }],
  socialLinks: { email: "alex@example.com", linkedin: "https://linkedin.com/in/alex", blog: "alex.example" },
}

const build = (data: TemplateData, template = data.config.template): string =>
  buildPortfolioHtml({ ...data, config: { ...data.config, template } })

const headings = (html: string): [number, string][] =>
  [...stripScriptsAndStyles(html).matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/g)].map((match) => [Number(match[1]), textContent(match[2])])

describe("page structure", () => {
  for (const template of TEMPLATES) {
    it(template, () => {
      for (const data of [EMPTY, FULL, { ...FULL, aiProjects: null, repos: [] }]) {
        const html = build(data, template)
        const levels = headings(html).map(([level]) => level)
        expect(levels.filter((level) => level === 1)).toHaveLength(1)
        expect(levels[0], "the name comes first").toBe(1)
        levels.slice(1).forEach((level, i) => expect(level - levels[i], "no skipped level").toBeLessThanOrEqual(1))

        expect(html).toContain('<html lang="en"')
        for (const landmark of ["<main ", "<nav ", "<footer "]) expect(html.split(landmark)).toHaveLength(2)

        const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1])
        expect(new Set(ids).size).toBe(ids.length)
        for (const [, target] of html.matchAll(/href="#([^"]+)"/g)) expect(ids).toContain(target)
      }
    })
  }

  it("shows only the name when there is nothing else", () => {
    for (const template of TEMPLATES) {
      expect(headings(build(EMPTY, template))).toEqual([[1, "Alex Doe"]])
    }
  })
})

describe("page content", () => {
  const visible = textContent(stripScriptsAndStyles(build(FULL)))

  it("shows confirmed text word for word", () => {
    expect(visible).toContain("Keeps __init__ and `code` and # all lines.")
  })

  it("shows roles with their dates and never says a role is current", () => {
    expect(visible).toContain("Mapco · Jan 2020 – Jul 2022")
    expect(visible).toContain("Newco · From Aug 2022")
    expect(visible).not.toContain("Present")
  })

  it("groups highlights by role and keeps every one of them", () => {
    const highlights = Array.from({ length: 9 }, (_, i) => `Engineer · Mapco: fact ${"abcdefghi"[i]}: done`)
    const html = build({ ...FULL, experience: undefined, aiResume: { highlights: [...highlights, "No role given"] } })
    expect(headings(html).filter(([, text]) => text === "Engineer")).toHaveLength(1)
    for (const letter of "abcdefghi") expect(html).toContain(`<li>fact ${letter}: done</li>`)
    expect(html).toContain("<li>No role given</li>")
  })

  it("lists each skill once, and prefers the confirmed list", () => {
    expect(build(FULL).match(/<li>(Go|go|SQL)<\/li>/g)).toEqual(["<li>Go</li>", "<li>SQL</li>"])
    expect(build({ ...FULL, repos: [], skills: ["Python"] })).toContain("<li>Python</li>")
  })

  it("does not repeat the tagline as the about text", () => {
    const html = build({ ...FULL, aiBio: FULL.heroTagline ?? null })
    expect(html).not.toContain('id="about"')
  })

  it("links only to safe addresses and shows no dead link", () => {
    const html = build({
      ...EMPTY,
      profile: { ...EMPTY.profile, html_url: "javascript:alert(1)", blog: "data:text/html,x" },
      aiProjects: [{ name: "atlas", url: "#", language: null, description: "Maps.", stars: 0, forks: 0 }],
      socialLinks: { email: "alex@example.com", linkedin: "http://linkedin.com/in/alex" },
    })
    expect([...html.matchAll(/<a href="([^"]*)"/g)].map((match) => match[1]).filter((href) => !href.startsWith("#"))).toEqual(["mailto:alex@example.com"])
  })
})

describe("photo", () => {
  const src = (data: Partial<TemplateData>, avatar = ""): string | undefined =>
    /<img src="([^"]*)"/.exec(build({ ...EMPTY, ...data, profile: { ...EMPTY.profile, avatar_url: avatar } }))?.[1]

  it("comes only from an upload or GitHub's image host", () => {
    expect(src({}, "https://github.com/alex-c.png?size=460")).toBe("https://avatars.githubusercontent.com/alex-c?size=460")
    expect(src({}, "https://avatars.githubusercontent.com/u/1?v=4")).toBe("https://avatars.githubusercontent.com/u/1?v=4")
    expect(src({ photoUrl: "data:image/png;base64,AAAA" })).toBe("data:image/png;base64,AAAA")
    for (const other of ["https://evil.example/a.png", "https://api.dicebear.com/x.svg", "https://avatars.githubusercontent.com.evil.example/u/1", "data:image/svg+xml;base64,AAAA"]) {
      expect(src({ photoUrl: other }, other)).toBeUndefined()
    }
  })
})

describe("template catalog", () => {
  it("covers every template once and offers a clear set", () => {
    expect(TEMPLATE_CATALOG.map(({ id }) => id).sort()).toEqual(TEMPLATE_OPTIONS.map(({ id }) => id).sort())
    expect(VISIBLE_TEMPLATES.length).toBeGreaterThanOrEqual(6)
    expect(VISIBLE_TEMPLATES.length).toBeLessThanOrEqual(10)
    expect(VISIBLE_TEMPLATES[0].id).toBe("minimal-clean")
    expect(VISIBLE_TEMPLATES.some((entry) => entry.hidden)).toBe(false)
  })
})
