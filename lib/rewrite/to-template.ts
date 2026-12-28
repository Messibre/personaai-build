import { paragraph } from "@/lib/outputs/paragraph"
import type { TemplateData } from "@/lib/templates/shared/types"
import type { AIProject, GitHubProfile, GitHubRepo, PortfolioConfig, SocialLinks } from "@/lib/types"
import type { Draft, Sentence } from "@/lib/schemas/draft"
import type { JobProfile, ProjectPick } from "@/lib/schemas/job"
import type { Vault } from "@/lib/schemas/vault"
import { usableVault } from "@/lib/vault/usable"

export interface BuildTemplateDataInput {
  vault: Vault
  draft: Draft
  picks: ProjectPick[]
  config: PortfolioConfig
  /** Job context is intentionally never rendered as a personal career claim. */
  job?: Pick<JobProfile, "title">
}

function joinSentences(sentences: Sentence[]): string {
  return paragraph(sentences.map((sentence) => sentence.text))
}

function hostOf(link: string): string | null {
  try {
    return new URL(link).hostname.toLowerCase().replace(/^www\./, "")
  } catch {
    return null
  }
}

/** GitHub is represented by the profile; every other personal link lands in the first free slot. */
function toSocialLinks(links: string[]): SocialLinks {
  const social: SocialLinks = {}
  for (const link of links) {
    const host = hostOf(link)
    if (!host || host === "github.com") continue
    if (host === "linkedin.com" || host.endsWith(".linkedin.com")) social.linkedin ??= link
    else if (host === "twitter.com" || host === "x.com") social.twitter ??= link
    else if (host === "substack.com" || host.endsWith(".substack.com")) social.substack ??= link
    else social.blog ??= link
  }
  return social
}

function toProfile(vault: Vault): GitHubProfile {
  const username = vault.github?.username ?? ""
  return {
    username,
    name: vault.person.name,
    bio: null,
    avatar_url: username
      ? `https://avatars.githubusercontent.com/${encodeURIComponent(username)}?size=460`
      : "",
    followers: 0,
    following: 0,
    public_repos: 0,
    html_url: username ? `https://github.com/${encodeURIComponent(username)}` : vault.person.links.find((link) => hostOf(link) === "github.com") ?? "",
    location: null,
    blog: null,
    company: null,
  }
}

function toAIProjects(vault: Vault, draft: Draft, picks: ProjectPick[]): AIProject[] {
  const sentencesByProject = new Map(draft.projects.map((project) => [project.projectId, project.sentences]))
  const projects: AIProject[] = []
  const seen = new Set<string>()

  for (const pick of picks) {
    if (seen.has(pick.projectId)) continue
    const sentences = sentencesByProject.get(pick.projectId)
    const project = vault.projects.find((candidate) => candidate.id === pick.projectId)
    if (!sentences || !project) continue
    const description = joinSentences(sentences)
    if (!description) continue
    seen.add(pick.projectId)
    projects.push({
      name: project.name,
      url: project.url ?? "#",
      language: project.primaryLanguage ?? null,
      description,
      stars: project.stats?.stars ?? 0,
      forks: project.stats?.forks ?? 0,
    })
  }
  return projects
}

/** Picked projects only, so Skills lists the technologies of the work actually shown. */
function toRepos(vault: Vault, picks: ProjectPick[]): GitHubRepo[] {
  const confirmedSkills = vault.skills.map((skill) => skill.name)
  const projects = picks
    .map((pick) => vault.projects.find((project) => project.id === pick.projectId))
    .filter((project): project is Vault["projects"][number] => Boolean(project))
  const seen = new Set(projects.map((project) => project.primaryLanguage?.toLowerCase()).filter(Boolean))
  const fresh = (names: string[]) =>
    names.filter((name) => {
      const key = name.toLowerCase()
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
  return projects
    .map((project, index) => ({
      name: project.name,
      description: null,
      language: project.primaryLanguage ?? null,
      stargazers_count: project.stats?.stars ?? 0,
      forks_count: project.stats?.forks ?? 0,
      html_url: project.url ?? "#",
      fork: false,
      topics: fresh([...project.techs, ...(index === 0 ? confirmedSkills : [])]),
      homepage: null,
    }))
}

export function buildTemplateData({ vault: whole, draft, picks, config }: BuildTemplateDataInput): TemplateData {
  const vault = usableVault(whole)
  const socialLinks = { ...toSocialLinks(vault.person.links), ...(vault.person.email ? { email: vault.person.email } : {}) }
  const about = joinSentences(draft.about)
  const tagline = draft.tagline.trim()
  const projects = toAIProjects(vault, draft, picks)
  const repos = toRepos(vault, picks)
  // Tools of the work shown, then the confirmed skills. Without a chosen project the skills still stand on their own.
  const skills = [...repos.flatMap((repo) => (repo.language ? [repo.language] : [])), ...repos.flatMap((repo) => repo.topics), ...(repos.length ? [] : vault.skills.map((skill) => skill.name))]
  const highlights = vault.experience.flatMap((item) => item.facts.map((fact) => `${item.title} · ${item.company}: ${fact.text}`))
  const available = new Set([...(about || tagline ? ["about"] : []), ...(projects.length ? ["projects"] : []), ...(skills.length ? ["skills"] : []), ...(vault.experience.length ? ["experience"] : []), ...(vault.education.length ? ["education"] : []), ...(vault.github || vault.person.links.some((link) => hostOf(link) === "github.com") || Object.values(socialLinks).some(Boolean) ? ["contact"] : [])])
  const sections = config.sections.filter((section) => available.has(section))

  return {
    education: vault.education,
    experience: vault.experience.map(({ title, company, start, end, facts }) => ({ title, company, ...(start ? { start } : {}), ...(end ? { end } : {}), facts: facts.map((fact) => fact.text) })),
    skills,
    profile: toProfile(vault),
    repos,
    resumeText: null,
    aiResume: highlights.length ? { highlights } : null,
    notionContent: null,
    config: { ...config, sections, socialLinks },
    photoUrl: null,
    aiBio: about || tagline || null,
    socialLinks,
    aiProjects: projects,
    heroTagline: tagline || null,
    targetRole: null,
  }
}
