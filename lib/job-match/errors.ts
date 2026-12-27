export type JobMatchErrorCode = "INVALID_INPUT" | "JOB_REQUIRED" | "FETCH_BLOCKED" | "GITHUB_ERROR"

/** The message is shown to the user, so it is always one of our own sentences. `reason` is a short word for the log. */
export class JobMatchError extends Error {
  constructor(
    readonly code: JobMatchErrorCode,
    message: string,
    readonly reason: string,
  ) {
    super(message)
    this.name = "JobMatchError"
  }
}
