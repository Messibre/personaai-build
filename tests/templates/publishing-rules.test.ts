import { createHash } from "node:crypto"
import { afterEach, describe, expect, it, vi } from "vitest"
import { personas, type PersonaId } from "../../fixtures/personas"
import { buildPortfolioHtml, PAGE_SCRIPT_CSP_HASH } from "../../lib/templates"
import type { TemplateData } from "../../lib/templates/shared/types"
import { COLOR_SCHEMES, type ColorScheme } from "../../lib/types"
import { ALL_SECTIONS, TEMPLATES } from "./helpers"

const SCHEMES = Object.keys(COLOR_SCHEMES) as ColorScheme[]
const HASH = /^[a-f0-9]{8,64}$/

function dataFor(personaId: PersonaId, template: TemplateData["config"]["template"], colorScheme: ColorScheme): TemplateData {
  const { github, resumeText, notionContent } = personas[personaId]
  return {
    profile: github.profile,
    repos: github.repos,
    resumeText,
    notionContent,
    photoUrl: null,
    aiBio: github.profile.bio,
    config: { template, colorScheme, sections: ALL_SECTIONS, socialLinks: {} },
    socialLinks: { email: "person@example.com", blog: "https://example.com" },
    aiResume: { highlights: [`Engineer · ${github.profile.company ?? "Studio"}: Built it <b>well</b>`] },
    education: [{ institution: 'School "of" <i>Things</i>', start: "2017", end: "2018" }],
  }
}

/** Every tag with its attributes, read the way a browser would for well-formed double-quoted markup. */
function tags(html: string): { name: string; attrs: [string, string][] }[] {
  const markup = html.replace(/(<(script|style)\b[^>]*>)[\s\S]*?(<\/\2>)/gi, "$1$3")
  return [...markup.matchAll(/<([a-z][a-z0-9-]*)((?:\s+[^\s=>"]+(?:="[^"]*")?)*)\s*\/?>/gi)].map((match) => ({
    name: match[1].toLowerCase(),
    attrs: [...match[2].matchAll(/([^\s=>"]+)(?:="([^"]*)")?/g)].map((attr): [string, string] => [attr[1].toLowerCase(), attr[2] ?? ""]),
  }))
}

function scriptsOf(html: string): { attrs: string; body: string }[] {
  return [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].map((match) => ({ attrs: match[1], body: match[2] }))
}

describe("every template works under the publishing Content-Security-Policy", () => {
  for (const template of TEMPLATES) {
    it(template, () => {
      for (const scheme of SCHEMES) {
        for (const persona of ["alex-chen", "malicious"] as const) {
          const html = buildPortfolioHtml(dataFor(persona, template, scheme), { reportUrl: "https://example.com/report?page=1" })

          const scripts = scriptsOf(html)
          expect(scripts).toHaveLength(1)
          expect(scripts[0].attrs, "inline, no src, no type").toBe("")
          expect(`'sha256-${createHash("sha256").update(scripts[0].body, "utf8").digest("base64")}'`).toBe(PAGE_SCRIPT_CSP_HASH)

          const all = tags(html)
          // Every "<" outside the script and style blocks starts a tag this parser understood, so nothing hides from the checks below.
          const outside = html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, "").replace(/^<!DOCTYPE html>/, "")
          const closing = (outside.match(/<\/[a-z][a-z0-9-]*>/gi) ?? []).length
          expect(all.length - 2 + closing).toBe((outside.match(/</g) ?? []).length)

          for (const { name, attrs } of all) {
            expect(["form", "iframe", "object", "embed", "base", "input", "svg", "b", "i"], `<${name}>`).not.toContain(name)
            for (const [attr, value] of attrs) {
              expect(attr.startsWith("on"), `event handler ${attr}`).toBe(false)
              expect(attr, "inline style").not.toBe("style")
              if (attr === "href" && name === "a") expect(value).toMatch(/^(#[a-z-]+$|https:\/\/|mailto:)/)
              if (attr === "href" && name === "link") expect(value).toMatch(/^(https:\/\/fonts\.(googleapis|gstatic)\.com|data:image\/svg\+xml,)/)
              if (attr === "src") expect(value).toMatch(/^(data:image\/|https:\/\/avatars\.githubusercontent\.com\/)/)
            }
          }
          const css = [...html.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((match) => match[1]).join("")
          expect(css).not.toMatch(/url\(|@import|expression\(/i)
        }
      }
    })
  }
})

describe("content is visible without JavaScript", () => {
  for (const template of TEMPLATES) {
    it(template, () => {
      const html = buildPortfolioHtml(dataFor("alex-chen", template, "ocean"))
      expect(html).not.toMatch(/opacity:\s*0(?![.\d])|visibility:\s*hidden/)
      const hidden = tags(html).filter(({ attrs }) => attrs.some(([name]) => name === "hidden"))
      expect(hidden.map(({ name }) => name), "only the light and dark button waits for the script").toEqual(["button"])
    })
  }
})

describe("same input, same bytes", () => {
  afterEach(() => vi.useRealTimers())
  for (const template of TEMPLATES) {
    it(template, () => {
      vi.useFakeTimers({ toFake: ["Date"] })
      vi.setSystemTime(new Date("2026-06-15T12:00:00Z"))
      const first = buildPortfolioHtml(dataFor("alex-chen", template, "forest"))
      vi.setSystemTime(new Date("2031-01-02T12:00:00Z"))
      expect(buildPortfolioHtml(dataFor("alex-chen", template, "forest"))).toBe(first)
    })
  }
})

describe("page extras", () => {
  const data = dataFor("alex-chen", "minimal-clean", "ocean")
  it("asks search engines to stay away unless the person chose to be found", () => {
    expect(buildPortfolioHtml(data)).toContain('<meta name="robots" content="noindex, nofollow">')
    expect(buildPortfolioHtml(data, { indexable: true })).toContain('<meta name="robots" content="index, follow">')
  })
  it("adds a valid build id and leaves out a bad one", () => {
    const buildId = "0123abcdef"
    expect(HASH.test(buildId)).toBe(true)
    expect(buildPortfolioHtml(data, { buildId })).toContain(`<meta name="personaai-build" content="${buildId}">`)
    for (const bad of ["short", 'aaaaaaaa"><script>', "ABCDEF0123", "a".repeat(65)]) {
      expect(buildPortfolioHtml(data, { buildId: bad })).toBe(buildPortfolioHtml(data))
    }
  })
  it("adds a valid page id and leaves out a bad one", () => {
    expect(buildPortfolioHtml(data, { pageId: "page_1-a" })).toContain('<meta name="personaai-page" content="page_1-a">')
    expect(buildPortfolioHtml(data, { pageId: '"><script>' })).toBe(buildPortfolioHtml(data))
  })
  it("links to the report page only for a safe address", () => {
    expect(buildPortfolioHtml(data)).toContain("Made with PersonaAI")
    expect(buildPortfolioHtml(data)).not.toContain("Report this page")
    expect(buildPortfolioHtml(data, { reportUrl: "https://example.com/report?a=1&b=2" })).toContain('href="https://example.com/report?a=1&amp;b=2"')
    for (const bad of ["javascript:alert(1)", "http://example.com", "//evil.example", "data:text/html,x"]) {
      expect(buildPortfolioHtml(data, { reportUrl: bad })).not.toContain("Report this page")
    }
  })
})
