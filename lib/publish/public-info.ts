import type { ApplicationRecord } from "@/lib/schemas/application"
import type { Vault } from "@/lib/schemas/vault"
import { attribute, type ScannedHtml } from "./html-scan"

export interface PublicInfo {
  name: string
  contacts: string[]
  photo: string | null
  projects: string[]
  experience: string[]
  education: string[]
  skills: string[]
  /** The web address, once the page has one. */
  address: string | null
  indexable: boolean
}

const EMAIL = /[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+/gi
const unique = (values: string[]) => [...new Set(values)]

/** Whole words only, so the skill "Go" is not found inside "Google". */
function contains(text: string, value: string): boolean {
  const wanted = value.replace(/\s+/g, " ").trim()
  const isWord = (char: string | undefined) => char !== undefined && /[\p{L}\p{N}]/u.test(char)
  for (let at = text.indexOf(wanted); wanted && at !== -1; at = text.indexOf(wanted, at + 1)) {
    if (!(isWord(wanted[0]) && isWord(text[at - 1])) && !(isWord(wanted.at(-1)) && isWord(text[at + wanted.length]))) return true
  }
  return false
}

function normalUrl(value: string): string {
  return URL.canParse(value) ? new URL(value).href.replace(/\/$/, "") : value
}

/**
 * Tells the user what becomes public. It reads the finished page, not the choices that made it, so a
 * mistake in a template shows up here too.
 */
export function publicInfoOf(
  page: ScannedHtml,
  record: ApplicationRecord,
  vault: Vault,
  options: { address: string | null; indexable: boolean; ownSite: string },
): PublicInfo {
  const shown = (value: string) => contains(page.text, value)
  const links = unique(page.tags.filter((tag) => tag.name === "a" || tag.name === "area").map((tag) => (attribute(tag, "href") ?? "").trim()))
  const linked = new Set(links.map(normalUrl))
  const picked = new Set(record.picks.map((pick) => pick.projectId))
  const projectUrls = new Set(vault.projects.flatMap((project) => (project.url ? [normalUrl(project.url)] : [])))
  // The report link and the credit line belong to this app, not to the person.
  const websites = links.filter((link) => /^https?:/i.test(link) && !projectUrls.has(normalUrl(link)) && URL.canParse(link) && new URL(link).origin !== new URL(options.ownSite).origin)
  const direct = links.filter((link) => /^(?:mailto|tel):/i.test(link)).map((link) => link.replace(/^[a-z]+:/i, "").split("?")[0])
  const photo = page.tags.filter((tag) => tag.name === "img").map((tag) => attribute(tag, "src") ?? "").find((src) => /^(?:https:|data:image\/)/i.test(src))
  const technologies = vault.projects.flatMap((project) => [...project.techs, ...(project.primaryLanguage ? [project.primaryLanguage] : [])])

  return {
    name: shown(vault.person.name) ? vault.person.name : "",
    contacts: unique([...direct, ...(page.text.match(EMAIL) ?? []), ...websites]),
    photo: photo ?? null,
    projects: vault.projects.filter((item) => shown(item.name) && (picked.has(item.id) || (item.url && linked.has(normalUrl(item.url))))).map((item) => item.name),
    experience: vault.experience.filter((item) => shown(item.company) && shown(item.title)).map((item) => `${item.title} · ${item.company}`),
    education: vault.education.filter((item) => shown(item.institution)).map((item) => [item.degree, item.institution].filter((part) => part && shown(part)).join(" · ")),
    skills: unique([...vault.skills.map((skill) => skill.name), ...technologies]).filter(shown),
    address: options.address,
    indexable: options.indexable,
  }
}
