import { takeDaily, type LimitResult } from "@/lib/security/limits"
import type { LLMClient, LLMGenerateRequest, LLMResult } from "./types"

export interface MeterOptions {
  /** Counts one call. The call is made only when this is ok. */
  take?: () => Promise<LimitResult>
  maxRetries?: number
  backoffMs?: number
}

/**
 * Counts every real model call, retries included, against the site's cap for the day.
 * Over the cap, or when nobody can count, it returns an error and the model is not called.
 */
export class MeteredClient implements LLMClient {
  private readonly take: () => Promise<LimitResult>
  private readonly maxRetries: number
  private readonly backoffMs: number

  /** `inner` must make at most one call per generate(). */
  constructor(
    private readonly inner: LLMClient,
    options: MeterOptions = {},
  ) {
    this.take = options.take ?? (() => takeDaily("gemini"))
    this.maxRetries = options.maxRetries ?? 2
    this.backoffMs = options.backoffMs ?? 300
  }

  async generate(request: LLMGenerateRequest): Promise<LLMResult> {
    for (let attempt = 0; ; attempt++) {
      const allowed = await this.take()
      if (!allowed.ok) return { ok: false, error: { kind: allowed.code === "limits_down" ? "limits_down" : "daily_limit" } }
      const result = await this.inner.generate(request)
      const canRetry = !result.ok && "retryable" in result.error && attempt < this.maxRetries && !request.signal?.aborted
      if (!canRetry) return result
      await new Promise((resolve) => setTimeout(resolve, this.backoffMs * (attempt + 1)))
    }
  }
}
