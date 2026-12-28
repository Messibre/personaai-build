import type { ColorScheme, TemplateStyle } from "@/lib/types"
import type { TemplateData } from "./shared/types"

/** Fictional layout content only; never mixed with a user's generated output. */
export function templatePreviewData(template: TemplateStyle, colorScheme: ColorScheme): TemplateData {
  const project = (name: string, description: string) => ({ name, url: "", language: null, description, stars: 0, forks: 0 })
  return {
    profile: { username: "sample", name: "Your Name", bio: null, avatar_url: "", followers: 0, following: 0, public_repos: 0, html_url: "", location: null, blog: null, company: null },
    config: { template, colorScheme, sections: ["about", "projects", "experience", "skills", "education", "contact"], socialLinks: {} },
    repos: [{ name: "sample", description: null, language: null, stargazers_count: 0, forks_count: 0, html_url: "", fork: false, topics: ["Your skill", "Another skill", "One more skill"], homepage: null }],
    resumeText: null, notionContent: null, photoUrl: null,
    aiBio: "This is a layout preview with fictional content. Your generated portfolio uses only the confirmed facts you choose to include.",
    heroTagline: "Your work, thoughtfully presented.",
    aiProjects: [
      project("Selected project", "Your confirmed project description appears here, with its context and the work you contributed."),
      project("Another project", "Choose and reorder the work you want to feature. This sample is not added to your vault."),
    ],
    experience: [
      { title: "Your role", company: "Your company", facts: ["A confirmed contribution appears here.", "And another one here."] },
      { title: "An earlier role", company: "Another company", facts: ["Each role keeps its own confirmed facts."] },
    ],
    education: [{ institution: "Your institution", degree: "Your qualification" }],
    socialLinks: { email: "you@example.com" },
  }
}
