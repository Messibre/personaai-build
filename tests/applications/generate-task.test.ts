import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { eventStream } from "@/lib/applications/event-stream"
import { cancelGenerateTask, runGenerateTask } from "@/lib/applications/generate-task"
import type { GenerateRequest, TaskEvent } from "@/lib/applications/requests"
import { deleteApplication, listApplications } from "@/lib/applications/store"
import { keys, MemoryKV, StorageError } from "@/lib/kv"
import type { LLMClient, LLMGenerateRequest, LLMResult } from "@/lib/llm/types"
import type { TailorDeps } from "@/lib/tailor/ports"
import type { StoredVault } from "@/lib/vault/repo"
import { generateBody, readEvents } from "../helpers/e2e"
import { draftFollowingLeads, readContextFromPrompt } from "../rewrite/helpers"
import { checkedByAI, makeDeps, POSTING, uxJob, uxPicks } from "../tailor/helpers"
import { sampleVault } from "./helpers"

const stored: StoredVault = { vault: sampleVault(), version: 3, meta: { createdAt: "2026-01-01T00:00:00.000Z" } }
const vaultId = stored.vault.id

function deferred() {
  let resolve: () => void = () => undefined
  const promise = new Promise<void>((done) => (resolve = done))
  return { promise, resolve }
}

/** A paid model that counts its calls. `during` runs while a call is open. */
function paidModel(during: (request: LLMGenerateRequest, call: number) => Promise<LLMResult | void> = async () => undefined) {
  const model = {
    calls: 0,
    client: {
      async generate(request) {
        model.calls += 1
        const answer = await during(request, model.calls)
        return answer ?? { ok: true, text: JSON.stringify(draftFollowingLeads(readContextFromPrompt(request.prompt))) }
      },
    } satisfies LLMClient,
  }
  return model
}

let kv: MemoryKV
let request: GenerateRequest

async function run(llm: LLMClient, changes: { request?: GenerateRequest; deps?: Partial<TailorDeps>; on?: (event: TaskEvent) => void } = {}): Promise<TaskEvent[]> {
  const events: TaskEvent[] = []
  await runGenerateTask({ request: changes.request ?? request, stored, deps: makeDeps({ llm, ...changes.deps }), kv, pollMs: 5 }, (event) => {
    events.push(event)
    changes.on?.(event)
  })
  return events
}

beforeEach(async () => {
  kv = new MemoryKV()
  await kv.set(keys.vault(vaultId), JSON.stringify(stored))
  request = generateBody(stored.vault, { job: uxJob, picks: uxPicks }, POSTING, { company: "Northwind" })
  vi.spyOn(console, "error").mockImplementation(() => undefined)
})
afterEach(() => {
  vi.restoreAllMocks()
})

it("leaves nothing behind when the vault is deleted while the task runs", async () => {
  const model = paidModel(async () => void (await kv.del(keys.vault(vaultId))))
  expect((await run(model.client)).at(-1)).toMatchObject({ type: "error", code: "locked", retry: false })
  expect(await listApplications(vaultId, kv)).toEqual([])
})

describe("a finished task", () => {
  it("is saved in full, with a check of exactly this draft", async () => {
    const model = paidModel()
    expect((await run(model.client)).at(-1)).toEqual({ type: "done", applicationId: request.requestId })
    const [record] = await listApplications(vaultId, kv)
    expect(record).toMatchObject({ id: request.requestId, version: 1, company: "Northwind", postingText: POSTING, check: { vaultVersion: 3 } })
    expect(record.draft.projects.length).toBeGreaterThan(0)
  })

  it("is never paid twice for one request id, even after the task record is gone", async () => {
    const model = paidModel()
    await run(model.client)
    expect(await run(model.client)).toEqual([{ type: "done", applicationId: request.requestId }])
    await kv.del(keys.task(vaultId, request.requestId))
    expect(await run(model.client)).toEqual([{ type: "done", applicationId: request.requestId }])
    expect(model.calls).toBe(1)
    expect(await listApplications(vaultId, kv)).toHaveLength(1)
  })

  it("does not write a job again after the user deleted it", async () => {
    const model = paidModel()
    await run(model.client)
    await deleteApplication(vaultId, request.requestId, kv)
    await run(model.client)
    expect(model.calls).toBe(1)
    expect(await listApplications(vaultId, kv)).toEqual([])
  })

  it("works the gaps out itself and drops matches that are not in the job", async () => {
    const forged = { ...request, gaps: [{ requirementId: "x", label: "Forged", level: "must" as const, message: "Forged" }], picks: [{ ...uxPicks[0], matchedRequirementIds: ["req_a11y", "forged"] }] }
    await run(paidModel().client, { request: forged })
    const [record] = await listApplications(vaultId, kv)
    expect(record.gaps).toEqual([])
    expect(record.picks[0].matchedRequirementIds).toEqual(["req_a11y"])
  })
})

describe("a repeat while the task is running", () => {
  it("joins it, shows its stages and gets the same result", async () => {
    const open = deferred()
    const release = deferred()
    const model = paidModel(async () => {
      open.resolve()
      await release.promise
    })
    const first = run(model.client)
    await open.promise
    const second = run(model.client)
    await new Promise((resolve) => setTimeout(resolve, 20))
    release.resolve()
    const [, joined] = await Promise.all([first, second])
    expect(joined[0]).toEqual({ type: "stage", stage: "writing" })
    expect(joined.at(-1)).toEqual({ type: "done", applicationId: request.requestId })
    expect(model.calls).toBe(1)
  })

  it("two at the very same moment still pay once", async () => {
    const model = paidModel()
    const results = await Promise.all([run(model.client), run(model.client), run(model.client)])
    for (const events of results) expect(events.at(-1)).toEqual({ type: "done", applicationId: request.requestId })
    expect(model.calls).toBe(1)
  })

  it("a lost connection does not stop the work", async () => {
    const release = deferred()
    const model = paidModel(() => release.promise)
    let work: Promise<unknown> = Promise.resolve()
    const response = eventStream((emit) => (work = runGenerateTask({ request, stored, deps: makeDeps({ llm: model.client }), kv, pollMs: 5 }, emit)) as Promise<void>)
    await response.body?.cancel()
    release.resolve()
    await work
    expect(await run(model.client)).toEqual([{ type: "done", applicationId: request.requestId }])
    expect(model.calls).toBe(1)
  })
})

describe("a failed task", () => {
  it("saves nothing, says so, and the same request id works the second time", async () => {
    const model = paidModel(async (_request, call) => (call === 1 ? { ok: false, error: { kind: "provider_down", retryable: true } } : undefined))
    const failed = (await run(model.client)).at(-1)
    expect(failed).toMatchObject({ type: "error", code: "ai_down", retry: true })
    expect(await listApplications(vaultId, kv)).toEqual([])
    expect((await run(model.client)).at(-1)).toMatchObject({ type: "done" })
  })

  it("fails closed when the fact check breaks", async () => {
    const checkDraft = async () => {
      throw new Error("secret detail")
    }
    const events = await run(paidModel().client, { deps: { checkDraft } })
    expect(events.at(-1)).toMatchObject({ type: "error", code: "check_failed", retry: true })
    expect(JSON.stringify(events)).not.toContain("secret detail")
    expect(await listApplications(vaultId, kv)).toEqual([])
  })

  it("can be tried again after storage broke in the middle of saving", async () => {
    const model = paidModel()
    vi.spyOn(kv, "replaceVersion").mockRejectedValueOnce(new StorageError("io", "Storage is unreachable."))
    expect((await run(model.client)).at(-1)).toMatchObject({ type: "error", code: "storage_down", retry: true })
    expect((await run(model.client)).at(-1)).toMatchObject({ type: "done" })
  })
})

describe("cancel", () => {
  it("aborts the call that is open, makes no further call and saves nothing", async () => {
    const model = paidModel(
      (call) =>
        new Promise((resolve) => {
          call.signal?.addEventListener("abort", () => resolve({ ok: false, error: { kind: "timeout" } }))
          void cancelGenerateTask(vaultId, request.requestId, kv)
        }),
    )
    const events = await run(model.client)
    expect(events.at(-1)).toMatchObject({ type: "error", code: "cancelled", retry: false })
    expect(model.calls).toBe(1)
    expect(await listApplications(vaultId, kv)).toEqual([])
    // A late repeat of the cancelled request pays nothing either.
    expect((await run(model.client)).at(-1)).toMatchObject({ code: "cancelled" })
    expect(model.calls).toBe(1)
  })

  it("stops before the paid check when the writing call could not be aborted", async () => {
    const model = paidModel(async () => void (await cancelGenerateTask(vaultId, request.requestId, kv)))
    const checkDraft = vi.fn(async (draft) => checkedByAI(draft))
    expect((await run(model.client, { deps: { checkDraft } })).at(-1)).toMatchObject({ code: "cancelled" })
    expect(checkDraft).not.toHaveBeenCalled()
    expect(await listApplications(vaultId, kv)).toEqual([])
  })

  it("either stops the task or says it is too late, never both", async () => {
    let answer: boolean | undefined
    const inTime = await run(paidModel().client, {
      deps: {
        checkDraft: async (draft) => {
          answer = await cancelGenerateTask(vaultId, request.requestId, kv)
          return checkedByAI(draft)
        },
      },
    })
    expect(answer).toBe(true)
    expect(inTime.at(-1)).toMatchObject({ code: "cancelled" })

    request = { ...request, requestId: crypto.randomUUID() }
    expect((await run(paidModel().client)).at(-1)).toMatchObject({ type: "done" })
    expect(await cancelGenerateTask(vaultId, request.requestId, kv)).toBe(false)
    expect(await listApplications(vaultId, kv)).toHaveLength(1)
  })

  it("tells a second tab that follows the task", async () => {
    const model = paidModel(
      (call) => new Promise((resolve) => call.signal?.addEventListener("abort", () => resolve({ ok: false, error: { kind: "timeout" } }))),
    )
    const first = run(model.client)
    await vi.waitFor(() => expect(model.calls).toBe(1))
    const second = run(model.client)
    await cancelGenerateTask(vaultId, request.requestId, kv)
    for (const events of await Promise.all([first, second])) expect(events.at(-1)).toMatchObject({ code: "cancelled" })
  })
})

it("eventStream writes one JSON object per line", async () => {
  const response = eventStream(async (emit) => {
    emit({ type: "stage", stage: "writing" })
    emit({ type: "done", applicationId: "1" })
  })
  expect(await readEvents(response)).toHaveLength(2)
})
