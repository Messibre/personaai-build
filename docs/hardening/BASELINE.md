# Baseline, before any fix

Commit `e31f455`, measured on 27 December 2026 on a local copy. No live service was used.

| Check | Result |
|---|---|
| `pnpm install --frozen-lockfile` | passed |
| `pnpm verify` | passed: 894 tests in 70 files, 36 lint warnings, 0 errors |
| `pnpm build` | passed |
| `pnpm audit` | 105 advisories: 7 critical, 43 high, 47 moderate, 8 low |

The full output is in `baseline/`. Screenshots of every page and step at 390, 768 and 1440 px are in `screenshots/before/`.
A sample vault (2 repositories and 1 resume) was 11,164 px tall at 390 px wide, with 71 buttons.

## The claims in the task, checked by running code

| Item | What was run | Result |
|---|---|---|
| 2.1 | The four invented sentences through `checkDraft` without AI | All 4 kept |
| 2.2 | The same four with an AI check that times out | All 4 kept |
| 2.3 | Edit "GPU-accelerated…" to "Led a team of 50 at a bank" | Confirmed, with the old quote still attached |
| 3.2 | `PUT /api/vault/abcdefgh` with no access code | 200 |
| 3.3 | 200 quick `GET /api/vault/abcdefgh` | 200 of 200 served |
| 3.6 | `isPrivateAddress` for the listed forms | See `baseline/claims.txt` |
| 3.11 | Headers on `/vault` | No CSP, HSTS, nosniff, frame or referrer header. `X-Powered-By` is sent |
| 6 | `/robots.txt`, `/sitemap.xml` | 404 and 404 |

## The real flow

```
/                 landing
/vault            type nothing, import GitHub or a resume
                    browser builds the vault and picks its id, then PUT /api/vault/<id>
                    the address becomes /vault?id=<id>, and that id is the only password
/tailor?id=<id>   paste a job
                    browser sends the whole vault in the body to analyze, generate, edit and publish
                    results live only in page memory; a reload loses them
publish           browser sends the raw draft; the server checks numbers and some words, never the AI check
                    one Vercel project per vault, shared by every job
/job-match        quick fit check; the report is kept in server memory
/legacy           the old generator
/admin            metrics, with a token
```

## Routes before the work

"Code" means the shared beta access code. When `BETA_ACCESS_CODE` is not set, those routes are open to everyone.
All limits were counted in the memory of one server and keyed on the first `x-forwarded-for` value, which a caller can fake.

| Route | Who can call it | What it costs | Limits |
|---|---|---|---|
| `GET /api/vault/[id]` | anyone with the id | storage read | none |
| `PUT /api/vault/[id]` | anyone, with an id they choose | storage write | 30 a minute |
| `DELETE /api/vault/[id]` | anyone with the id | storage write | 30 a minute |
| `POST /api/import/repos` | code | about 4 GitHub calls per repository, 6 at most | 5 a minute |
| `POST /api/import/resume` | code | 1 to 2 Gemini calls | 5 a minute |
| `POST /api/questions/draft` | code | 1 to 2 Gemini calls | 20 a minute |
| `POST /api/tailor/analyze` | code | none (rules only) | 10 a minute |
| `POST /api/tailor/generate` | code | 2 to 4 Gemini calls | 5 a minute |
| `POST /api/tailor/edit` | code | 1 Gemini call | 20 a minute |
| `GET /api/tailor/template-preview` | anyone | none | per minute, no code |
| `POST /api/tailor/publish` | code | Vercel project and deployment | 5 a day per vault, 3 a minute |
| `GET /api/tailor/publish/status` | signed 1 hour token | Vercel read | 60 a minute |
| `POST /api/job-match` | code | GitHub calls, 1 Gemini call when `AI_ENHANCE=true` | 5 a minute |
| `POST /api/job-match/cover-letter` | code | none (rules only) | 10 a minute |
| `POST /api/github`, `/api/parse-resume`, `/api/notion` | code | GitHub, CPU, outside fetch | 10, 5 and 5 a minute |
| `POST /api/generate`, `/api/ai-content`, `/api/ai-template` | code | Gemini calls | 5 a minute each |
| `POST /api/deploy` | code, and only with `ENABLE_LEGACY_DEPLOY=true` | Vercel | 2 a minute |
| `GET /api/admin/metrics` | `ADMIN_TOKEN` | reads every vault | none |
