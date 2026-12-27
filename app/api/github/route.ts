import { failure, problem } from "@/lib/api/private-route"
import { isRecord, readJsonBody } from "@/lib/api/read-json"
import { GitHubError, fetchGitHubProfile, fetchGitHubRepos } from "@/lib/github"
import { ONE_MINUTE_MS, withGuards } from "@/lib/security/guard"
import { privateJson } from "@/lib/session/session"

const STATUS_BY_CODE = {
  not_found: 404,
  rate_limited: 429,
  upstream: 502,
} as const

async function handlePost(request: Request): Promise<Response> {
  try {
    const body = await readJsonBody(request, 10_000)
    if (!body.ok) return body.response
    const username = isRecord(body.data) && typeof body.data.username === "string" ? body.data.username.trim().replace(/[^a-zA-Z0-9-]/g, "") : ""
    if (!username) return problem(400, "invalid_body", "Enter a GitHub username.")

    const [profile, repos] = await Promise.all([fetchGitHubProfile(username), fetchGitHubRepos(username)])
    return privateJson({ profile, repos })
  } catch (error) {
    if (error instanceof GitHubError) return problem(STATUS_BY_CODE[error.code], error.code, error.message)
    return failure(error, "github")
  }
}

export const POST = withGuards(handlePost, { route: "github", max: 10, windowMs: ONE_MINUTE_MS })
