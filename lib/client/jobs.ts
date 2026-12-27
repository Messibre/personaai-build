import type { ApplicationPatch, ApplicationView, EditRequest, EditResult } from "@/lib/applications/requests"
import type { ApplicationSummary } from "@/lib/schemas/application"
import type { PageView } from "@/lib/schemas/page"
import type { Application } from "@/lib/schemas/vault"
import type { Analysis } from "./jobs-form"
import { request, type RequestFailure } from "./request"

export const analyzePosting = (postingText: string, signal: AbortSignal) =>
  request<Analysis>("/api/tailor/analyze", { method: "POST", body: { postingText }, signal })

export interface JobsAnswer {
  applications: ApplicationSummary[]
  /** From before results were saved: a title and a date, nothing to open. */
  older: Application[]
}
export const loadJobs = (signal?: AbortSignal) => request<JobsAnswer>("/api/applications", { signal })

type JobAnswer = { application: ApplicationView }
export const loadJob = async (id: string, signal?: AbortSignal) => (await request<JobAnswer>(`/api/applications/${id}`, { signal })).application
export const patchJob = async (id: string, body: ApplicationPatch) => (await request<JobAnswer>(`/api/applications/${id}`, { method: "PATCH", body })).application
export const editJob = (id: string, body: EditRequest) => request<JobAnswer & { result: EditResult }>(`/api/applications/${id}/edit`, { method: "POST", body })
export const recheckJob = async (id: string, version: number) => (await request<JobAnswer>(`/api/applications/${id}/recheck`, { method: "POST", body: { version } })).application
export const deleteJob = (id: string) => request<{ deleted: true }>(`/api/applications/${id}`, { method: "DELETE" })

/** After a 409 the answer carries the job as it is now. */
export function newerJob(failure: RequestFailure): ApplicationView | null {
  const { application } = failure.body
  return failure.kind === "conflict" && typeof application === "object" && application !== null && "draft" in application ? (application as ApplicationView) : null
}

/** The page of each job. */
export function pagesByJob(pages: readonly PageView[]): Map<string, PageView> {
  return new Map(pages.flatMap((page) => (page.applicationId ? [[page.applicationId, page] as const] : [])))
}

const DATE = new Intl.DateTimeFormat("en", { day: "numeric", month: "short", year: "numeric" })
export function dateText(iso: string): string {
  const at = new Date(iso)
  return Number.isNaN(at.getTime()) ? "" : DATE.format(at)
}
