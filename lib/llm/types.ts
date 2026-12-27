export interface LLMGenerateRequest {
  system?: string
  prompt: string
  maxOutputTokens: number
  signal?: AbortSignal
  responseMimeType?: string
  /** Lower bound for this call's timeout; the client never waits less than its configured timeout. */
  minTimeoutMs?: number
}

export type LLMResult =
  | {
      ok: true
      text: string
      usage?: {
        inputTokens: number
        outputTokens: number
      }
    }
  | {
      ok: false
      error: LLMError
    }

export type LLMError =
  | { kind: "config"; message: string }
  | { kind: "timeout" }
  | { kind: "rate_limited"; retryable: true }
  | { kind: "provider_down"; retryable: true }
  | { kind: "bad_request"; message: string }
  /** The site's cap for model calls today is reached, or the calls cannot be counted. No call was made. */
  | { kind: "daily_limit" }
  | { kind: "limits_down" }

export interface LLMClient {
  generate(req: LLMGenerateRequest): Promise<LLMResult>
}
