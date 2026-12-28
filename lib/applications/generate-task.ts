import { z } from "zod"
import { getKV, keys, StorageError, type KV } from "@/lib/kv"
import type { LLMClient } from "@/lib/llm/types"
import type { ApplicationRecord } from "@/lib/schemas/application"
import { generateStage, checkPosting, validatePicks, type TailorError } from "@/lib/tailor/pipeline"
import { outputVault } from "@/lib/tailor/output-vault"
import type { TailorDeps } from "@/lib/tailor/ports"
import { reconcileSelection } from "@/lib/tailor/preferences"
import { loadVault, type StoredVault } from "@/lib/vault/repo"
import { stampDraft } from "./check-stamp"
import type { GenerateRequest, TaskEvent } from "./requests"
import { postingHash } from "./posting-hash"
import { deleteApplication, getApplication, saveApplication } from "./store"

/*
 * One request id is one paid task. The id is also the id of the saved job, so even after the task
 * record has expired a repeat finds the result instead of paying again.
 *
 *   task record      claimed once, says which stage is running, later says "done"
 *   decision record  whoever writes it first wins: "saving" (the worker) or "cancelled" (the user)
 */

/** The task stops itself before its claim ends, so two workers can never run for one id. */
const DEADLINE_MS = 280_000
const CLAIM_SECONDS = 330
const DECISION_SECONDS = 60 * 60
const DONE_SECONDS = 7 * 24 * 60 * 60

const taskSchema = z.discriminatedUnion("state", [
  z.object({ state: z.literal("running"), stage: z.enum(["writing", "checking", "saving"]) }),
  z.object({ state: z.literal("done"), applicationId: z.string() }),
])
type Task = z.infer<typeof taskSchema>

const decisionKey = (vaultId: string, requestId: string) => keys.task(vaultId, `${requestId}:decision`)

async function readTask(kv: KV, vaultId: string, requestId: string): Promise<Task | null> {
  const raw = await kv.get(keys.task(vaultId, requestId))
  return raw === null ? null : taskSchema.parse(JSON.parse(raw))
}

type ErrorEvent = Extract<TaskEvent, { type: "error" }>
const errorEvent = (code: string, error: string, retry: boolean): ErrorEvent => ({ type: "error", code, error, retry })

const CANCELLED = errorEvent("cancelled", "Stopped. Nothing was saved.", false)
const STILL_RUNNING = errorEvent("still_running", "This is taking longer than usual. Try again to see the result.", true)
const INTERRUPTED = errorEvent("interrupted", "This did not finish. Nothing was saved. Please try again.", true)

/** Ends a task early with an answer for the user. */
class TaskStopped extends Error {
  constructor(readonly event: ErrorEvent) {
    super(event.code)
    this.name = "TaskStopped"
  }
}

export interface GenerateContext {
  request: GenerateRequest
  stored: StoredVault
  deps: TailorDeps
  kv?: KV
  /** How often a running task looks for a cancel, and a repeat looks for the result. */
  pollMs?: number
}

/** True when this request id already started or finished. Then nothing is validated or paid again. */
export async function isKnownTask(vaultId: string, requestId: string, kv: KV = getKV()): Promise<boolean> {
  return (await readTask(kv, vaultId, requestId)) !== null || (await getApplication(vaultId, requestId, kv)) !== null
}

/** Problems the user can fix, found before anything is claimed or paid. */
export function generateProblem({ request, stored }: Pick<GenerateContext, "request" | "stored">): TailorError | null {
  const posting = checkPosting(request.postingText)
  if (posting) return posting
  const picks = validatePicks(outputVault(stored.vault, request.selection), request.picks)
  return picks ? { code: "invalid_picks", message: picks } : null
}

/** Looks at the cancel flag before every paid call, and gives every call the signal that stops it. */
function stoppable(llm: LLMClient, signal: AbortSignal, isCancelled: () => Promise<boolean>): LLMClient {
  return {
    async generate(request) {
      if (signal.aborted || (await isCancelled())) return { ok: false, error: { kind: "timeout" } }
      return llm.generate({ ...request, signal: request.signal ? AbortSignal.any([request.signal, signal]) : signal })
    },
  }
}

async function buildRecord({ request, stored, deps }: GenerateContext, onChecking: () => Promise<void>): Promise<ApplicationRecord> {
  const { vault, version } = stored
  const selection = reconcileSelection(vault, request.selection)
  const chosen = outputVault(vault, selection)
  const requirementIds = new Set(request.job.requirements.map((item) => item.id))
  const picks = request.picks.map((pick) => ({ ...pick, matchedRequirementIds: pick.matchedRequirementIds.filter((id) => requirementIds.has(id)) }))

  const result = await generateStage(deps, { vault: chosen, job: request.job, picks }, onChecking)
  if (!result.ok) throw new TaskStopped(errorEvent(result.error.code, result.error.message, result.error.code !== "invalid_picks"))

  const { draft, states, removed } = result.data
  const now = deps.now()
  return {
    version: 1,
    id: request.requestId,
    vaultId: vault.id,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    ...(request.company ? { company: request.company } : {}),
    postingText: request.postingText,
    postingHash: postingHash(request.postingText),
    job: request.job,
    gaps: deps.detectGaps(request.job, chosen),
    picks: result.data.picks,
    selection,
    template: request.template,
    colorScheme: request.colorScheme,
    draft,
    removed,
    check: stampDraft({ draft, states, vault: chosen, vaultVersion: version, now }),
  }
}

/** Follows a task that another request is running. */
async function join(context: Required<GenerateContext>, emit: (event: TaskEvent) => void): Promise<void> {
  const { kv, pollMs, stored, request } = context
  const until = Date.now() + DEADLINE_MS
  let shown = ""
  while (Date.now() < until) {
    const task = await readTask(kv, stored.vault.id, request.requestId)
    if (!task) {
      const cancelled = (await kv.get(decisionKey(stored.vault.id, request.requestId))) === "cancelled"
      return emit(cancelled ? CANCELLED : INTERRUPTED)
    }
    if (task.state === "done") return emit({ type: "done", applicationId: task.applicationId })
    if (task.stage !== shown) emit({ type: "stage", stage: task.stage })
    shown = task.stage
    await new Promise((resolve) => setTimeout(resolve, pollMs))
  }
  emit(STILL_RUNNING)
}

/** Runs the task, joins it, or answers with the saved result. It always ends with "done" or "error". */
export async function runGenerateTask(input: GenerateContext, emit: (event: TaskEvent) => void): Promise<void> {
  try {
    await claimAndRun({ kv: getKV(), pollMs: 1000, ...input }, emit)
  } catch (error) {
    const storage = error instanceof StorageError
    console.error(`[generate] failed error=${error instanceof Error ? error.name : "unknown"}`)
    emit(storage ? errorEvent("storage_down", "We cannot reach your saved work right now. Please try again.", true) : INTERRUPTED)
  }
}

async function claimAndRun(context: Required<GenerateContext>, emit: (event: TaskEvent) => void): Promise<void> {
  const { kv, pollMs, stored, request, deps } = context
  const vaultId = stored.vault.id
  const taskKey = keys.task(vaultId, request.requestId)
  const decision = decisionKey(vaultId, request.requestId)

  if (await getApplication(vaultId, request.requestId, kv)) return emit({ type: "done", applicationId: request.requestId })
  const running = (stage: "writing" | "checking" | "saving") => JSON.stringify({ state: "running", stage } satisfies Task)
  if (!(await kv.setIfAbsent(taskKey, running("writing"), { ttlSeconds: CLAIM_SECONDS }))) return join(context, emit)

  const started = Date.now()
  const controller = new AbortController()
  const isCancelled = async () => (await kv.get(decision)) === "cancelled"
  const enter = async (stage: "checking" | "saving") => {
    if (await isCancelled()) throw new TaskStopped(CANCELLED)
    if (Date.now() - started > DEADLINE_MS) throw new TaskStopped(INTERRUPTED)
    await kv.set(taskKey, running(stage), { ttlSeconds: CLAIM_SECONDS })
    emit({ type: "stage", stage })
  }
  const deadline = setTimeout(() => controller.abort(), DEADLINE_MS)
  // A failed look is harmless here: the flag is read again before every paid call and before saving.
  const watch = setInterval(() => void isCancelled().then((yes) => yes && controller.abort(), () => undefined), pollMs)

  try {
    // A worker that died while saving leaves its mark behind. This run needs a fresh one.
    if ((await kv.get(decision)) === "saving") await kv.del(decision)
    emit({ type: "stage", stage: "writing" })
    const llm = stoppable(deps.llm, controller.signal, isCancelled)
    const record = await buildRecord({ ...context, deps: { ...deps, llm } }, () => enter("checking"))

    await enter("saving")
    if (!(await kv.setIfAbsent(decision, "saving", { ttlSeconds: DECISION_SECONDS }))) throw new TaskStopped(CANCELLED)
    await saveApplication(record, null, kv)
    // The vault may have been deleted while this ran. Then nothing of it may stay behind.
    if (!(await loadVault(vaultId, kv))) {
      await deleteApplication(vaultId, record.id, kv)
      throw new TaskStopped(errorEvent("locked", "This work was deleted, so nothing was saved.", false))
    }
    await kv.set(taskKey, JSON.stringify({ state: "done", applicationId: record.id } satisfies Task), { ttlSeconds: DONE_SECONDS })
    emit({ type: "done", applicationId: record.id })
  } catch (error) {
    // Asked before the claim is given back, so a repeat of a cancelled request cannot start in between.
    const cancelled = await isCancelled()
    await kv.del(taskKey)
    if (cancelled) return emit(CANCELLED)
    if (!(error instanceof TaskStopped)) throw error
    emit(error.event)
  } finally {
    clearTimeout(deadline)
    clearInterval(watch)
  }
}

/** False when there is nothing left to stop: the result is being saved or is there already. */
export async function cancelGenerateTask(vaultId: string, requestId: string, kv: KV = getKV()): Promise<boolean> {
  if (await getApplication(vaultId, requestId, kv)) return false
  const key = decisionKey(vaultId, requestId)
  if (await kv.setIfAbsent(key, "cancelled", { ttlSeconds: DECISION_SECONDS })) return true
  return (await kv.get(key)) === "cancelled"
}
