# What was asked, and where it is proved

Every row was run with mock services. "Unit" files are in `tests/`, "browser" files in `tests/browser/`. Open points are at the end.

## The truth promise

| # | Item | Proof |
|---|---|---|
| 2.1 | Stronger code checks | `check/check-draft`, `check/retold`, `check/eval`. Numbers: `TRUTH.md` |
| 2.2 | Fail closed; publish only a checked draft kept on the server | `applications/check-stamp`, `publish/service`, browser `safety`, `faults`, `jobs` |
| 2.3 | An edited fact loses its old quote | `ingest/merge`, `client/review`, browser `work` (GitHub) |
| 2.4 | Imported jobs, schools, skills, names and links need a yes | `tailor/output-truth`, `ingest/merge`, browser `work` (resume) |
| 2.5 | "Confirmed by you" is not "verified by PersonaAI" | `check/wording` |

## Security

| # | Item | Proof |
|---|---|---|
| 3.1 | Secret in `#`, hashed, cookie, old links move, new link, lock, download, delete, analytics | `session/repo`, `vault/routes`, `security/proxy`, browser `work`, `safety`, `quality` |
| 3.2 | The server makes ids; making needs the code and has limits | `vault/routes`, `security/guard` |
| 3.3 | Shared limits, trusted address, daily caps, stop when the limiter is down | `security/limits`, `llm/metered`, browser `limits` |
| 3.4 | Publishing is off in production unless enabled and protected | `publish/service`, `security/guard` |
| 3.5 | Caps, switch, footer, report, take down, strict page policy, noindex | `publish/*`, `templates/publishing-rules`, browser `jobs`, `safety` |
| 3.6 | Private addresses in every form; connect to the checked address | `security/safe-fetch` |
| 3.7 | Notion and link reading use the safe way | `security/guarded-fetch`, `security/page-text`, `security/host-matching` |
| 3.8 | Limits on counts and on streamed size | `api/read-json`, `vault/routes` |
| 3.9 | Two tabs: 409, both changes kept | `client/vault-session`, browser `work` (two tabs) |
| 3.10 | Patched packages, pinned actions | `scripts/workflow`, `pnpm audit` in CI |
| 3.11 | Security headers | `security/proxy`, `publish/html-guard`, browser `quality` |
| 3.12, 3.13 | Old generator is off in production | `security/legacy` |
| 3.14 | Admin: limited tries, token not stored, no names in metrics | `security/guard`, `metrics/route` |
| 3.15 | No personal text in logs | `ingest/privacy`, `scripts/console-calls`, `vault/routes` |

## Flows

| # | Item | Proof |
|---|---|---|
| 4.1 | One page and address for each job | `publish/service`, browser `jobs` (returning person) |
| 4.2 | "Online" only after the address shows this version | `publish/service`, browser `safety` |
| 4.3 | A failed build is not reused | `publish/service`, browser `faults` |
| 4.4 | My pages; deleting takes pages down or says what is left | `publish/removal`, `publish/left-behind`, browser `jobs`, `faults` |
| 4.5 | Finished jobs are saved | `applications/*`, browser `jobs` (reload) |
| 4.6 | Adding a fact loses nothing else | `e2e/j5-edit` |
| 4.7 | Quick fit reports are kept for 24 hours; the text about GitHub | `job-match/routes` |
| 4.8 | Progress, stop, safe retry, no double charge | `applications/generate-task`, `client/task-stream`, browser `jobs` (double click), `faults` |

## Interface and search

| Step | Proof |
|---|---|
| 5 | browser `work`, `jobs`, `quality` (axe rules for WCAG 2.2 AA in light and dark, 360 px, 44 px targets, keyboard, no JavaScript on the landing page, resume as real text on one or two pages). Pictures: `screenshots/before` and `screenshots/after`. Templates: `templates/*` |
| 6 | `seo/*`, `site/paths`, browser `quality` (private screens are not cached or indexed) |
| 7 | all of `tests/browser`, in CI with audit and secret scan |

## Open

- The code checker refuses most honest rewordings (67 of 80 on the last held-out set). The exact fact is shown in their place.
- Real Gemini, Upstash and Vercel were never used. `docs/RELEASE.md` starts with a preview for that.
- Somebody who opens another person's link in a browser with nothing open is not asked first. Asking everybody each time would be in the way of honest use. With other work open, the app does ask.
- No test in Safari or Firefox, with a screen reader, or on a real printer.
- A very long resume (7 jobs with 6 long facts each) prints on 3 pages. No fact is cut without asking.
- The first request of an old `?id=` link still has the secret in it, so it reaches the request log of Vercel once.
- The legal facts on `/privacy` are for the owner to fill in.
