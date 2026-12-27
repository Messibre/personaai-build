import { StorageError } from "@/lib/kv"
import { privateJson } from "@/lib/session/session"
import { JobMatchError } from "./errors"

/** The quick check page reads `{ ok: false, error: { code, message } }`. */
export function fitProblem(status: number, code: string, message: string): Response {
  return privateJson({ ok: false, error: { code, message } }, { status })
}

/** Only codes are logged: a raw message can hold a web address, a name or posting text. */
export function fitFailure(error: unknown, label: string): Response {
  if (error instanceof JobMatchError) {
    console.error(`[${label}] ${error.code} reason=${error.reason}`)
    return fitProblem(422, error.code, error.message)
  }
  if (error instanceof StorageError) {
    console.error(`[${label}] storage failed code=${error.code}`)
    return fitProblem(503, "storage_down", "We cannot reach our storage right now. Please try again.")
  }
  console.error(`[${label}] failed error=${error instanceof Error ? error.name : "unknown"}`)
  return fitProblem(500, "JOB_MATCH_FAILED", "Something went wrong. Please try again.")
}

/** The size limit answers with our common error shape, so it is changed to the shape of this page. */
export function fitBodyProblem(response: Response): Response {
  return response.status === 413
    ? fitProblem(413, "TOO_LARGE", "That is too much text. Please shorten it.")
    : fitProblem(400, "INVALID_INPUT", "This request could not be read. Reload the page and try again.")
}
