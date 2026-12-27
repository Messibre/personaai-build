import type { PageView } from "@/lib/schemas/page"

export interface PersonRow {
  /** A number made for this answer only. Names stay on the server. */
  label: string
  applicationCount: number
  distinctCount: number
  firstAt: string
  secondAt?: string
  status: "one" | "returned" | "same_sitting"
  feedback: { accurate: boolean; note?: string }[]
}

export interface Metrics {
  headline: string
  testedUsers: number
  returners: number
  sameSittingSecond: number
  feedbackCount: number
  accurateCount: number
  unreadableVaults: number
  perUser: PersonRow[]
}

export type AdminPage = PageView & { projectName: string; vaultDeleted: boolean; stillOnline: boolean; publishingBlocked: boolean }
export interface AdminPages {
  publishing: { allowed: boolean; paused: boolean }
  pages: AdminPage[]
}

export interface AdminReport {
  id: string
  createdAt: string
  page: string
  pageId?: string
  reason: string
  details?: string
}

export class AdminFailure extends Error {
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message)
    this.name = "AdminFailure"
  }
}

/** The token goes only into this header. It is never stored, and never part of an address. */
export async function adminSend(token: string, path: "metrics" | "metrics?format=csv" | "pages" | "reports", body?: unknown): Promise<Response> {
  let response: Response
  try {
    response = await fetch(`/api/admin/${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      cache: "no-store",
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
  } catch {
    throw new AdminFailure("The site cannot be reached. Check your connection and try again.", "offline")
  }
  if (response.ok) return response
  const answer = (await response.json().catch(() => ({}))) as { error?: unknown; code?: unknown }
  throw new AdminFailure(typeof answer.error === "string" ? answer.error : "Something went wrong. Please try again.", String(answer.code ?? response.status))
}

export const adminGet = async <T>(token: string, path: "metrics" | "pages" | "reports"): Promise<T> => (await (await adminSend(token, path)).json()) as T

export const failureText = (error: unknown) => (error instanceof AdminFailure ? error.message : "Something went wrong on this page. Please try again.")
