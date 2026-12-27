/** What went wrong and what to do next, in words for the person who reads it. */
export interface Problem {
  kind: "offline" | "access_code" | "limit" | "down" | "refused"
  title: string
  text: string
}

export const OFFLINE: Problem = {
  kind: "offline",
  title: "We cannot reach the site",
  text: "Check your connection and try again. Your text is still here.",
}

export const UNREADABLE: Problem = { kind: "refused", title: "The answer could not be read", text: "Your text is still here. Please try again." }

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {}
}

/** Routes answer `{ error: "text" }` or the older `{ error: { message: "text" } }`. */
function serverText(body: unknown): string | null {
  const { error } = record(body)
  const text = typeof error === "string" ? error : record(error).message
  return typeof text === "string" && text.trim() ? text : null
}

function waitText(header: string | null): string {
  const seconds = Number.parseInt(header ?? "", 10)
  if (!Number.isFinite(seconds) || seconds <= 0) return "Wait a moment, then try again."
  if (seconds < 90) return `Try again in ${seconds} seconds.`
  const minutes = Math.ceil(seconds / 60)
  return minutes < 90 ? `Try again in about ${minutes} minutes.` : `Try again in about ${Math.ceil(minutes / 60)} hours.`
}

export async function problemFrom(response: Response): Promise<Problem> {
  let body: unknown = null
  try {
    body = await response.json()
  } catch {
    // Not JSON, for example an error page from the host. The status still says enough.
  }
  const text = serverText(body)
  if (response.status === 401) {
    return { kind: "access_code", title: "This part needs an access code", text: "Enter the code you got from the owner of this site, then try again. Your text is still here." }
  }
  if (response.status === 429) {
    return { kind: "limit", title: "You reached the limit for now", text: `${waitText(response.headers.get("Retry-After"))} Your text is still here.` }
  }
  if (response.status === 503) {
    return { kind: "down", title: "This is not available right now", text: text ?? "A service that we need is down. Please try again in a few minutes. Your text is still here." }
  }
  return { kind: "refused", title: "That did not work", text: text ?? "Something went wrong on our side. Please try again. Your text is still here." }
}
