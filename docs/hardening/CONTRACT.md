# Shared contract for feat/hardening

Agreed before the work was split. If the code and this file disagree, fix one of them in the same commit.

## Words

| Word | Meaning |
|---|---|
| vault | one person's saved work. Has an internal id, which is **not** a password |
| private link | `https://<site>/open#k=<secret>`. The secret is the only password. Only its SHA-256 is stored |
| session | an httpOnly cookie for one vault, made by opening a private link |
| application | one job: posting, choices, checked draft, results. In the interface it is called a **job** |
| page | one public page for one application, with its own address for its whole life |

## Storage

Everything goes through `KV` (`lib/kv`). Keys are in `lib/kv/keys.ts`. Nothing else may talk to Upstash or the file system for user data.
Saves of a vault, an application and a page use `replaceVersion`, so two writers can never silently overwrite each other.

## Rules every private route follows

1. `requireSession(request)` first. Never read a vault id, a secret or a whole vault from the request.
2. Load the vault on the server. The browser sends ids and choices only.
3. Answer with `privateJson` (`Cache-Control: no-store`).
4. Errors are `{ error, code }`. `error` is a plain sentence a person can act on. `code` is for the interface.
5. Never log text from a vault, resume, posting, prompt or model. Log a code or an error name.

Shared codes: `locked` 401, `access_code` 401, `cross_site` 403, `other_vault` 409, `version_conflict` 409, `too_many_requests` 429, `daily_limit` 429, `storage_down` 503, `limits_down` 503, `ai_down` 503, `publishing_off` 503.

## Routes

"Paid" routes spend Gemini calls or publish. They stop when the shared limiter cannot be reached.
"Code" means the beta access code (header `x-access-code`), needed when `BETA_ACCESS_CODE` is set.

### Access and storage

| Route | Body | Answer |
|---|---|---|
| `POST /api/session` | `{ secret, replace? }` | `{ vaultRef, legacy }` and the cookie. 404 `bad_link`. 409 `other_work_open` when this device shows other work and `replace` is not true |
| `DELETE /api/session` | | `{ ok: true }`, clears the cookie on this device |
| `POST /api/vault` (code) | `{ name? }` | 201 `{ vault, version, link, secret }` and the cookie |
| `GET /api/vault` | | `{ vault, version, link }` |
| `PUT /api/vault` | `{ vault, baseVersion }` | `{ vault, version }` or 409 `{ code: "version_conflict", vault, version }` |
| `DELETE /api/vault` | `{ confirm: "delete", removePages: boolean }` | `{ deleted: true, pages: [{ url, jobTitle, removed }] }` |
| `POST /api/vault/link` | | `{ secret, link }`. The old link stops working |
| `PATCH /api/vault/link` | `{ secret }` | `{ link }` when it matches, 400 `wrong_link` when not |
| `GET /api/vault/export` | | a JSON file: vault, applications, pages |

`link` is always `{ createdAt, legacy, savedAt? }`. The secret is returned only by the two calls that create it.

### Import and questions (code, paid where Gemini is used)

| Route | Body | Answer |
|---|---|---|
| `POST /api/github` | `{ username }` | `{ profile, repos }` |
| `POST /api/import/repos` | `{ username, repoNames }` | `Project[]`, nothing confirmed |
| `POST /api/import/resume` (paid) | `{ text }` | `ResumeExtraction`, nothing confirmed |
| `POST /api/parse-resume` | PDF form | `{ text }` |
| `POST /api/questions/draft` (paid, session) | `{ projectId }` | `{ drafts }` |

### Jobs (session, code)

| Route | Body | Answer |
|---|---|---|
| `POST /api/tailor/analyze` | `{ postingText }` | `{ job, gaps, picks, unconfirmed }` |
| `POST /api/tailor/generate` (paid) | `GenerateRequest` | a stream of `TaskEvent` lines (NDJSON) |
| `POST /api/tailor/cancel` | `{ requestId }` | `{ cancelled }` |
| `GET /api/applications` | | `{ applications: ApplicationSummary[], older: Application[] }` |
| `GET /api/applications/[id]` | | `{ application: ApplicationView }` |
| `PATCH /api/applications/[id]` | `ApplicationPatch` | `{ application }` or 409 |
| `DELETE /api/applications/[id]` | | `{ deleted: true }`. 409 `has_page` when a page is still public |
| `POST /api/applications/[id]/edit` (paid) | `{ version, path, text, factIds }` | `{ application, result }` |
| `POST /api/applications/[id]/recheck` (paid) | `{ version }` | `{ application }` |
| `GET /api/tailor/template-preview` | `?template=&colorScheme=` | sample HTML |

```ts
GenerateRequest = { requestId: uuid, postingText, company?, job, gaps?, picks, selection, template, colorScheme }
TaskEvent =
  | { type: "stage", stage: "writing" | "checking" | "saving" }
  | { type: "done", applicationId: string }
  | { type: "error", code: string, error: string, retry: boolean }
ApplicationPatch = { version, company?, template?, colorScheme?, selection?, feedback? }
ApplicationView = Omit<ApplicationRecord, "vaultId"> & {
  outputs: { portfolioHtml, resumeHtml, resumeText, noteText, noteWordCount }
  /** Why it cannot be published right now, or null. */
  blocked: null | "not_checked" | "facts_changed" | "check_expired"
  /** Text left out of the outputs because a fact behind it changed or is gone. */
  leftOut: string[]
}
```

The same `requestId` never pays twice: a repeat gets the saved result, or joins the running task.

### Public pages (session, code)

| Route | Body | Answer |
|---|---|---|
| `POST /api/pages/preview` | `{ applicationId, indexable? }` | `{ html, buildId, publicInfo }` |
| `POST /api/pages` (paid) | `{ applicationId, applicationVersion, indexable, confirmPublic: true, buildId }`, with the `buildId` of the preview the user saw | 202 `{ page: PageView }` |
| `GET /api/pages` | | `{ pages: PageView[] }` |
| `GET /api/pages/[id]` | | `{ page }`. Moves a building page forward and opens the address to check it |
| `DELETE /api/pages/[id]` | | `{ page }`, or 502 `remove_failed` |
| `POST /api/report` (no session) | `{ page, reason, details? }` | `{ ok: true }` |

`publicInfo` is `{ name, contacts: string[], photo: string | null, projects: string[], experience: string[], education: string[], skills: string[], address: string | null, indexable }`.

A 409 on an application also carries the current `application`. A job with nothing usable answers `vault_empty` with `unconfirmed` counts.
More codes from the pages routes: `preview_changed` (look at the preview again), `publishing_blocked` (a page of this person was taken down; the owner can lift it with `{ action: "allow", page }`), `not_found`, `invalid_body`, `publish_failed`, `in_progress`, `page_removed`, `taken_down`, `unsafe_page`, `too_large`. Some of them carry the current `page`. `GET /api/pages` can carry a `warning`. Preview takes an optional `indexable`.

### In the browser

Private pages live in `app/(app)` and share one `VaultProvider`. `lib/client/vault-session.ts` saves in order and merges with other tabs. `lib/client/request.ts` turns every failed request into a `RequestFailure` whose `message` can be shown as it is.

### Quick fit check, admin, old generator

| Route | Notes |
|---|---|
| `POST /api/job-match`, `POST /api/job-match/cover-letter` | reports are kept in `KV` for 24 hours |
| `GET /api/admin/metrics`, `GET/POST /api/admin/pages`, `GET /api/admin/reports` | bearer `ADMIN_TOKEN`, attempts are limited |
| `/api/generate`, `/api/ai-content`, `/api/ai-template`, `/api/notion`, `/api/deploy` | 404 in production unless `ENABLE_LEGACY=true` |

## Truth

`checkDraft(draft, vault, llm, options)` returns `{ clean, removed, states }`.

- Every sentence in `clean` has a state (`lib/schemas/tailor.ts`).
- A sentence is `exact` when it is the user's own confirmed fact. That needs no AI.
- Anything else needs the code checks **and** the AI check. If the AI check cannot run, a generated sentence is replaced by its exact fact, and a sentence the user typed becomes `not_checked`.
- `usableVault(vault)` (`lib/vault/usable.ts`) returns only what the user confirmed. Every prompt and every output starts from it.
- Publishing needs a stored application whose `check` has no `not_checked` entry, has not expired, and whose fact hashes still match the vault. `blockedReason(record, vault)` in `lib/applications/check-stamp.ts` is the only place that decides this.

## Pages of the app

`/` · `/start` · `/open` · `/vault` (My work) · `/vault/review` · `/jobs` · `/jobs/new` · `/jobs/[id]` · `/jobs/[id]/publish` · `/pages` · `/settings` · `/job-match` · `/privacy` · `/help` · `/report` · `/admin` · `/legacy`

`/vault?id=…` and `/tailor?id=…` are redirected by `proxy.ts` to `/open?next=…#k=…`. `/tailor` without an id goes to `/jobs/new`.

## Who edits what

| Agent | Files |
|---|---|
| truth | `lib/check/**`, `lib/ingest/{github,merge,resume,summary}.ts`, `lib/questions/{confirm,draft,evidence,questions}.ts`, `lib/vault/{ops,usable}.ts`, `lib/outputs/**`, `lib/rewrite/**`, `lib/job/**`, `evals/**`, matching tests |
| applications | `lib/tailor/**`, `lib/applications/**`, `lib/api/**`, `app/api/{tailor,applications,import,questions,parse-resume,github}/**` (not `tailor/publish`), matching tests, `tests/e2e/**` |
| access | `lib/security/**`, `lib/session/**`, `lib/vault/**` except `ops` and `usable`, `lib/kv/**`, `lib/llm/{index,metered}.ts`, `lib/job-match/**`, `lib/metrics/**`, `app/api/{session,vault,admin/metrics,job-match,generate,ai-content,ai-template,notion,deploy}/**`, `app/legacy/layout.tsx`, `proxy.ts`, `next.config.mjs`, `.env.example`, `.github/**`, `tests/{security,session,vault,kv,job-match,metrics,scripts}/**` |
| publishing | `lib/publish/**`, `app/api/{pages,report}/**`, `app/api/admin/{pages,reports}/**`, `app/api/tailor/publish/**` (remove), `tests/publish/**` |
| templates | `lib/templates/**`, `tests/templates/**`, `docs/template-audit.md` |
| product UI | `components/{vault,jobs,pages,settings,start,outputs,security,admin}/**`, `app/(app)/{start,open,vault,jobs,pages,settings}/**`, `app/admin/**`, `lib/client/**`, `lib/**/client.ts` |
| landing and SEO | `app/page.tsx`, `app/{privacy,help,report,job-match}/**`, `app/{sitemap,robots,llms,manifest}*`, `components/{landing,public}/**`, `lib/seo/**` |
| lead | `lib/schemas/**`, `app/layout.tsx`, `app/globals.css`, `components/{site,ui}/**`, `tests/browser/**`, `docs/**`, `package.json`, merges |
