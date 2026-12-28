import type { SectionId } from "../../types"
import { DATA_IMAGE, httpsUrl } from "./escape"
import type { TemplateData } from "./types"

export interface Link {
  label: string
  href: string
}

export interface Role {
  title: string
  /** Company and dates, or empty. */
  detail: string
  facts: string[]
}

/** What a page may show. Plain, unescaped text: only `html` turns it into markup. */
export interface PageContent {
  name: string
  photo: string | null
  tagline: string
  about: string
  projects: { name: string; text: string; language: string; link: Link | null }[]
  skills: string[]
  summary: string
  roles: Role[]
  education: Role[]
  contact: Link[]
}

const clean = (value: string | null | undefined): string => value?.trim() ?? ""

/** A photo the page's policy allows: an uploaded picture, or the avatar straight from GitHub's image host. */
function photoSource(input: string | null): string | null {
  const value = clean(input)
  if (value.length < 3_000_000 && DATA_IMAGE.test(value)) return value
  const href = httpsUrl(value)
  if (!href) return null
  const url = new URL(href)
  if (url.hostname === "avatars.githubusercontent.com") return href
  // github.com/<user>.png only redirects to the image host, and the policy blocks the first step.
  const user = url.hostname === "github.com" ? /^\/([A-Za-z0-9-]+)\.png$/.exec(url.pathname)?.[1] : undefined
  return user ? `https://avatars.githubusercontent.com/${user}?size=460` : null
}

function hostOf(href: string): string {
  return new URL(href).hostname.replace(/^www\./, "")
}

function link(input: string | null | undefined, label?: string): Link | null {
  const href = httpsUrl(input)
  return href ? { href, label: label ?? hostOf(href) } : null
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

function date(value: string | undefined): string {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(clean(value))
  return match ? `${MONTHS[Number(match[2]) - 1]} ${match[1]}` : clean(value)
}

/** A missing end date means "not told", so it never becomes "Present". */
function period(start?: string, end?: string): string {
  const [from, to] = [date(start), date(end)]
  if (from && to) return from === to ? from : `${from} – ${to}`
  return from ? `From ${from}` : to && `Until ${to}`
}

const joined = (...parts: string[]): string => parts.filter(Boolean).join(" · ")

function rolesFrom(data: TemplateData): Role[] {
  if (data.experience) {
    return data.experience.map((role) => ({
      title: clean(role.title),
      detail: joined(clean(role.company), period(role.start, role.end)),
      facts: role.facts.map(clean).filter(Boolean),
    }))
  }
  const roles = new Map<string, Role>()
  for (const highlight of data.aiResume?.highlights ?? []) {
    const match = /^(.+?) · (.+?): ([\s\S]+)$/.exec(highlight)
    const [title, detail, fact] = match ? [match[1], match[2], match[3]] : ["", "", highlight]
    const key = JSON.stringify([title, detail])
    const role = roles.get(key) ?? { title, detail, facts: [] }
    role.facts.push(fact.trim())
    roles.set(key, role)
  }
  return [...roles.values()]
}

function projectsFrom(data: TemplateData): PageContent["projects"] {
  const projects = data.aiProjects?.length
    ? data.aiProjects.map((p) => ({ name: p.name, text: p.description, language: p.language, url: p.url }))
    : data.repos.filter((r) => !r.fork).slice(0, 6).map((r) => ({ name: r.name, text: r.description, language: r.language, url: r.html_url }))
  return projects.map((p) => {
    // "#" stands for "no address" in the data, and "#" is not a link worth showing.
    const target = p.url === "#" ? null : link(p.url)
    return {
      name: clean(p.name),
      text: clean(p.text),
      language: clean(p.language),
      link: target && hostOf(target.href) === "github.com" ? { ...target, label: "GitHub" } : target,
    }
  })
}

function unique(names: (string | null)[]): string[] {
  const seen = new Map<string, string>()
  for (const name of names) {
    const value = clean(name)
    if (value && !seen.has(value.toLowerCase())) seen.set(value.toLowerCase(), value)
  }
  return [...seen.values()]
}

function contactFrom(data: TemplateData): Link[] {
  const social = data.socialLinks ?? {}
  const email = clean(social.email)
  const links = [
    /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email) ? { label: email, href: `mailto:${encodeURIComponent(email).replace("%40", "@")}` } : null,
    link(social.linkedin, "LinkedIn"),
    link(data.profile.html_url, "GitHub"),
    link(social.twitter, "X"),
    link(social.substack, "Substack"),
    link(social.blog || data.profile.blog),
  ]
  return links.filter((item): item is Link => item !== null)
}

export function pageContent(data: TemplateData): PageContent {
  const has = (section: SectionId) => data.config.sections.includes(section)
  const tagline = clean(data.heroTagline)
  const about = clean(data.aiBio) || clean(data.profile.bio)
  return {
    name: clean(data.profile.name) || clean(data.profile.username) || "Portfolio",
    photo: photoSource(data.photoUrl) ?? photoSource(data.profile.avatar_url),
    tagline,
    about: has("about") && about !== tagline ? about : "",
    projects: has("projects") ? projectsFrom(data).filter((project) => project.name) : [],
    skills: has("skills") ? unique(data.skills ?? [...data.repos.map((repo) => repo.language), ...data.repos.flatMap((repo) => repo.topics)]) : [],
    summary: has("experience") ? clean(data.aiResume?.summary) : "",
    roles: has("experience") ? rolesFrom(data).filter((role) => role.title || role.facts.length) : [],
    education: has("education")
      ? (data.education ?? []).map((entry) => ({
          title: clean(entry.institution),
          detail: joined(clean(entry.degree), period(entry.start, entry.end)),
          facts: [],
        }))
      : [],
    contact: has("contact") ? contactFrom(data) : [],
  }
}
