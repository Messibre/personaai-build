# The flow and the routes after the work

The state before is in `BASELINE.md`. Shapes and error codes are in `CONTRACT.md`.

```
/                    landing
/start               GitHub, resume or by hand     POST /api/vault: the server makes the id and the secret
                     the private link is shown once: /open#k=<secret>
/open#k=…            the secret leaves the address bar first, then POST /api/session -> httpOnly cookie, 30 days
/vault               My work                        /vault/review: Keep, Fix or Remove, one at a time
/vault/questions     one question at a time
/jobs/new            posting -> what fits -> choose -> write   (progress, cancel, retry without a second charge)
/jobs/[id]           page, resume, note. Edits are checked on the server and saved there
publish              the browser sends the job id, its version and the id of the preview it showed. The server uses its own checked text
/pages               each job has its own page and address: update, take down
/settings            new link, lock, download, delete

Old links: /vault?id=… and /tailor?id=…  ->  /open?next=…#k=…  ->  same way in
```

## Who can call what

- **Session**: the cookie of an open private link. Another website cannot use it.
- **Code**: `BETA_ACCESS_CODE`. In production these routes are closed when no code is set, unless `OPEN_ACCESS=true`.
- **Paid**: counted in shared storage. When it cannot count, it stops.

Limits are for one visitor. The daily caps for the whole site are `MAX_DAILY_GEMINI_CALLS` (500), `MAX_DAILY_NEW_VAULTS` (200) and `MAX_DAILY_PUBLISHES` (50).

| Route | Who | Cost | Limits |
|---|---|---|---|
| `POST /api/vault` | code | storage | 5 a minute, 10 a day, site cap |
| `GET`, `PUT`, `DELETE /api/vault` | session | storage | 120, 60 and 5 a minute |
| `GET /api/vault/export` | session | storage | 10 a minute |
| `POST`, `PATCH /api/vault/link` | session | storage | 5 a minute and 30 a day; 10 a minute |
| `POST /api/session` | anyone with a secret | storage | 10 in ten minutes, 60 a day |
| `DELETE /api/session` | anyone | storage | 30 a minute |
| `POST /api/import/repos` | code | GitHub | 5 a minute |
| `POST /api/import/resume` | code, paid | Gemini | 5 a minute, site cap |
| `POST /api/questions/draft` | code, paid | Gemini | 20 a minute, site cap |
| `POST /api/tailor/analyze` | code | none, rules only | 10 a minute |
| `POST /api/tailor/generate` | session, code, paid | Gemini | 5 a minute, site cap |
| `POST /api/tailor/cancel` | session, code | storage | 30 a minute |
| `GET /api/tailor/template-preview` | anyone | none | 60 a minute |
| `GET /api/applications`, `GET`, `PATCH`, `DELETE /api/applications/[id]` | session, code | storage | 60, 120, 60 and 30 a minute |
| `POST /api/applications/[id]/edit`, `/recheck` | session, code, paid | Gemini | 20 and 10 a minute, site cap |
| `POST /api/pages` | session, code, paid | Vercel | 5 a minute, 5 a day per vault, 10 a day per visitor, site cap |
| `GET /api/pages`, `POST /api/pages/preview` | session | storage | 60 and 30 a minute |
| `GET`, `DELETE /api/pages/[id]` | session | Vercel | 60 and 10 a minute |
| `POST /api/report` | anyone | storage | 5 a minute |
| `/api/admin/{metrics,pages,reports}` | `ADMIN_TOKEN` | storage, Vercel | 30 a minute, locked after 10 wrong tokens |
| `POST /api/github`, `/api/parse-resume` | code | GitHub, CPU | 10 and 5 a minute |
| `POST /api/job-match`, `/cover-letter` | code | GitHub, Gemini with `AI_ENHANCE` | 5 a minute and 50 a day; 10 a minute |
| `POST /api/{generate,ai-content,ai-template,notion,deploy}` | 404 in production | Gemini, Vercel | old generator only |

`tests/scripts/guard-coverage.test.ts` fails when a route has no limit.
