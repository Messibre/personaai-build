import { z } from "zod"
import { failure } from "@/lib/api/private-route"
import { readJsonBody } from "@/lib/api/read-json"
import { GitHubInputError, GitHubRateLimitError, fetchRepoDeepDive } from "@/lib/github"
import { repoToProjectDraft } from "@/lib/ingest/github"
import { MAX_IMPORT_REPOS } from "@/lib/ingest/merge"
import type { Project } from "@/lib/schemas/vault"
import { privateJson } from "@/lib/session/session"
import { errorResponse } from "@/lib/tailor/http"

import { ONE_MINUTE_MS, withGuards } from "@/lib/security/guard"

export const runtime = "nodejs"

const MAX_BODY_BYTES = 1_000_000
const GITHUB_NAME = z
  .string()
  .max(100)
  .regex(/^[A-Za-z0-9._-]+$/)
  .refine((value) => value !== "." && value !== "..")

const bodySchema = z.object({
  username: GITHUB_NAME,
  repoNames: z.array(GITHUB_NAME).min(1).max(MAX_IMPORT_REPOS),
})

async function handle(request: Request): Promise<Response> {
  try {
    const body = await readJsonBody(request, MAX_BODY_BYTES)
    if (!body.ok) return body.response

    const parsed = bodySchema.safeParse(body.data)
    if (!parsed.success) {
      const tooMany = parsed.error.issues.some((issue) => issue.code === "too_big" && issue.path[0] === "repoNames")
      return errorResponse(
        400,
        tooMany ? `Import at most ${MAX_IMPORT_REPOS} repositories at a time.` : "Provide a valid GitHub username and 1 to 6 repository names.",
        "invalid_body",
      )
    }

    const { username } = parsed.data
    const seenNames = new Set<string>()
    const repoNames = parsed.data.repoNames.filter((name) => {
      const key = name.toLowerCase()
      if (seenNames.has(key)) return false
      seenNames.add(key)
      return true
    })

    const projects: Project[] = []
    for (const repo of repoNames) {
      projects.push(repoToProjectDraft(await fetchRepoDeepDive(username, repo)))
    }
    return privateJson(projects)
  } catch (error) {
    if (error instanceof GitHubRateLimitError) {
      return errorResponse(429, "GitHub rate limit reached. Wait a while and try again, or ask the site owner to configure GITHUB_TOKEN.", "rate_limited")
    }
    if (error instanceof GitHubInputError) return errorResponse(400, error.message, "invalid_body")
    return failure(error, "import/repos")
  }
}

export const POST = withGuards(handle, { route: "import/repos", max: 5, windowMs: ONE_MINUTE_MS })
