import { describe, expect, it } from "vitest"
import { buildPortfolioHtml } from "../../lib/templates"
import type { BuildInput } from "./helpers"
import { ALL_SECTIONS, TEMPLATES, renderTemplate, stripScriptsAndStyles, textContent } from "./helpers"

/** Claims the templates used to make without data to back them. See docs/template-audit.md. */
export const UNSUPPORTED_CLAIM_DENYLIST = [
  "Active",
  "Copy email",
  "noreply.github.com",
  "Worldwide",
  "Your University",
  "B.Sc.",
  "Bootcamp",
  "Self-taught",
  "Creative mind with an eye for detail",
  "Building robust, clean, and performant",
  "Missions Completed",
  "Recent Projects",
  "Have a project in mind",
  "inbox is open",
  "work together",
  "Updated",
  "Open Source",
  "Case Study",
  "Frameworks",
  "focused on",
  "Focused on",
  "Developer",
  "Designer",
  "coder",
  "Featured",
  "Expertise",
  "Currently",
  "Present",
  "Building",
]

const MINIMAL: BuildInput = {
  profile: {
    username: "sam-rivera",
    name: "Sam Rivera",
    bio: null,
    avatar_url: "",
    followers: 0,
    following: 0,
    public_repos: 0,
    html_url: "https://github.com/sam-rivera",
    location: null,
    blog: null,
    company: null,
  },
  repos: [
    {
      name: "route-planner",
      description: "Plans delivery routes.",
      language: null,
      stargazers_count: 0,
      forks_count: 0,
      html_url: "https://github.com/sam-rivera/route-planner",
      fork: false,
      topics: [],
      homepage: null,
    },
  ],
  resumeText: null,
  notionContent: null,
  photoUrl: null,
}

function visibleText(html: string): string {
  return textContent(stripScriptsAndStyles(html).replace(/&#\d+;|&#x[0-9a-f]+;/gi, " "))
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

describe("no unsupported claims (minimal data: a name and one project)", () => {
  for (const template of TEMPLATES) {
    describe(template, () => {
      const html = renderTemplate(MINIMAL, template)
      const visible = visibleText(html)

      it("contains none of the denylisted phrases", () => {
        for (const phrase of UNSUPPORTED_CLAIM_DENYLIST) {
          const asWord = new RegExp(`(^|[^A-Za-z])${escapeRegExp(phrase)}([^A-Za-z]|$)`)
          expect(asWord.test(visible) || html.includes(phrase) && phrase.includes("."), `"${phrase}" found`).toBe(false)
        }
      })

      it("shows no number that is not derived from the data", () => {
        expect(visible.match(/\d+/g) ?? []).toEqual([])
      })
    })
  }
})

describe("things nobody confirmed stay off the page", () => {
  for (const template of TEMPLATES) {
    it(template, () => {
      const html = buildPortfolioHtml({
        ...MINIMAL,
        profile: { ...MINIMAL.profile, followers: 4217, following: 31, public_repos: 913, company: "Mystery Corp" },
        repos: [{ ...MINIMAL.repos[0], description: null, stargazers_count: 5555, forks_count: 77, language: "Go", topics: ["maps"] }],
        aiProjects: null,
        aiBio: null,
        resumeText: "EXPERIENCE\nChief Officer | Big Bank\n2019\n- Ran it all\nEDUCATION\nFancy University, PhD",
        targetRole: "Astronaut",
        config: { template, colorScheme: "ocean", sections: ALL_SECTIONS, socialLinks: {} },
      })
      const visible = visibleText(html)
      expect(visible.match(/\d+/g) ?? [], "counts from GitHub").toEqual([])
      for (const text of ["Astronaut", "Mystery Corp", "Chief Officer", "Fancy University", "star", "follower"]) {
        expect(stripScriptsAndStyles(html)).not.toContain(text)
      }
      // Language and topic are shown as they are, never turned into a sentence.
      expect(html).not.toMatch(/\b(a|an) Go\b/i)
    })
  }
})
