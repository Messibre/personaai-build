import type { GitHubProfile, GitHubRepo, PortfolioConfig, AIProject, SocialLinks } from "../../types"

export interface TemplateData {
  education?: { institution: string; degree?: string; start?: string; end?: string }[]
  /** Confirmed roles. When absent, roles are read back from the "Title · Company: fact" highlights. */
  experience?: { title: string; company: string; start?: string; end?: string; facts: string[] }[]
  /** Confirmed skills. When absent, they are the languages and topics of `repos`. */
  skills?: string[]
  profile: GitHubProfile
  repos: GitHubRepo[]
  /** Kept for the callers. Raw resume text is never shown: nobody confirmed it line by line. */
  resumeText: string | null
  aiResume?: { summary?: string; highlights?: string[] } | null
  notionContent: string | null
  config: PortfolioConfig
  photoUrl: string | null
  aiBio: string | null
  socialLinks?: SocialLinks
  aiProjects?: AIProject[] | null
  heroTagline?: string | null
  /** The job, not a fact about the person, so no template shows it. */
  targetRole?: string | null
}

export interface PageExtras {
  /** Lets the publisher check that the address serves this exact build. */
  buildId?: string
  pageId?: string
  /** False unless the person chose to be found by search engines. */
  indexable?: boolean
  reportUrl?: string
}
