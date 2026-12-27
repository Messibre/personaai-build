import { absoluteUrl } from "@/lib/seo/site"

export const dynamic = "force-static"

/** A short, plain summary for language models. It says the same as the public pages and names no private address. */
export function GET(): Response {
  const text = `# PersonaAI

> People save their real work as facts and confirm each one. For each job posting they get a portfolio page, a resume and a short note, built from those confirmed facts.

- A sentence that the confirmed facts do not support is taken out, and the person sees why.
- "Confirmed" means that the person said the fact is true. PersonaAI does not verify it.
- The check can be wrong in both directions.
- PersonaAI is a free beta. It has no accounts: each person gets one private link.
- The quick fit check compares a job posting with public GitHub repositories and an optional resume. It needs a GitHub username.

## Pages

- [What it does, with a sample](${absoluteUrl("/")})
- [Quick fit check](${absoluteUrl("/job-match")})
- [Help](${absoluteUrl("/help")})
- [Privacy](${absoluteUrl("/privacy")})
`
  return new Response(text, { headers: { "Content-Type": "text/plain; charset=utf-8" } })
}
