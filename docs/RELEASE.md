# Release plan for feat/hardening

For the site owner. **Nothing here was run.** Do the steps in this order. Plan about one quiet hour, and tell users first.

Three facts decide the order:

- **Moving is one way.** An old vault moves to the new format the first time its owner opens it, and the old copy is deleted. The old code cannot read a moved vault.
- **Old deployments stay reachable.** Every Vercel deployment keeps its own address and its own keys. The old, open `PUT /api/vault/<id>` works there until you cut it off (step 7).
- **Publishing starts closed.** In production it needs both `PUBLISHING_ENABLED=true` and `BETA_ACCESS_CODE`.

## 1. Before you start

1. Check that CI is green for the branch: verify, browser tests, audit and secret scan.
2. Write down the current production deployment in Vercel. That is your way back.
3. Look for pages that share one address: `docs/hardening/OLD-PAGES.md`. Save the list in a private place.
4. Read `/privacy` on a preview and fill in the owner facts (step 3). A lawyer should read them. We did not guess any legal fact.

## 2. Backup

1. In the Upstash console, open the database and make a **backup** (or export). Name it with the date.
2. Restore it into a **new, empty** database and check that the number of keys is the same. A backup you never restored is a guess.
3. Keep it private: it holds old vault ids, which are passwords. Delete it when you no longer need a way back, and at the latest after the time you name on `/privacy`. People who delete their vault expect it to be gone from there too.

## 3. Environment variables

`.env.example` explains every line. For production:

| Variable | Value | Without it |
|---|---|---|
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | the same database as today | nothing can be saved, paid actions stop |
| `BETA_ACCESS_CODE` | new, from `openssl rand -base64 24` | new work, Gemini and publishing are closed |
| `ADMIN_TOKEN` | new, from `openssl rand -base64 32` | `/admin` is closed |
| `NEXT_PUBLIC_SITE_URL` | `https://<your domain>` | wrong links in the sitemap and on published pages |
| `LLM_PROVIDER`, `GEMINI_API_KEY_1` | `gemini`, your key | no writing |
| `GITHUB_TOKEN` | a token without rights | GitHub answers slowly run out |
| `VERCEL_TOKEN`, `VERCEL_TEAM_ID` | best in a **separate Vercel team** that holds only user pages | no publishing |
| `PUBLISHING_ENABLED` | `false` for now | same as `false` |
| `MAX_DAILY_GEMINI_CALLS`, `MAX_DAILY_NEW_VAULTS`, `MAX_DAILY_PUBLISHES` | start low, for example 100, 30, 10 | 500, 200, 50 |
| `OWNER_NAME`, `OWNER_CONTACT`, `OWNER_LEGAL_BASIS`, `OWNER_SERVER_REGIONS`, `OWNER_GEMINI_TERMS` | your facts | `/privacy` says that they are missing |
| `GOOGLE_SITE_VERIFICATION` | from Google Search Console, optional | no Google check |

Leave `ENABLE_LEGACY`, `ENABLE_LEGACY_DEPLOY` and `OPEN_ACCESS` unset. Leave `TRUSTED_IP_HEADER` unset on Vercel.

## 4. Try it on a preview

1. Give **Preview** its own empty Upstash database, its own access code and its own Vercel team. A preview with the production database would move real vaults.
2. Deploy the branch as a preview and run section 6 there, publishing included. This is the first time the code meets the real Gemini, Upstash and Vercel. All tests so far used stand-ins.
3. Try about 20 real job texts with the real model. Count how often a sentence is replaced by the exact fact. If results read too stiff, that is a product decision, not a reason to loosen the check.

## 5. Deploy

1. Repeat the backup (section 2) right before you deploy.
2. Deploy to production with `PUBLISHING_ENABLED=false`.
3. Run checks 1 to 6 below.
4. Set `PUBLISHING_ENABLED=true`, redeploy, and run checks 7 and 8 with invented data.

## 6. Checks after the deploy

| # | Do | Expect |
|---|---|---|
| 1 | `curl -sI https://<domain>/vault` | CSP, HSTS, nosniff, `no-referrer`, `no-store`, no `X-Powered-By` |
| 2 | open `/robots.txt`, `/sitemap.xml` | 200, with your domain |
| 3 | open `/legacy`; `POST /api/generate` | 404 for both |
| 4 | `curl -X PUT https://<domain>/api/vault/abcdefgh -d '{}'` | 404 |
| 5 | make a vault without the code | refused |
| 6 | open one of **your own** old `?id=` links | your work opens, the address bar is clean, the app offers a new link |
| 7 | publish two jobs | two addresses, the first page does not change |
| 8 | take both down; delete the vault | both addresses are gone |

Then watch `/admin` and the Vercel logs for two days: failed saves, `limits_down`, reports.

## 7. Cut off the old version

Do this once the checks pass, and before you announce anything.

1. **Rotate the Upstash token.** Put the new one in production and redeploy. Old deployments keep the old token, so they can no longer read or change vaults. This is the important step.
2. Rotate `VERCEL_TOKEN` and the Gemini keys in the same way.
3. Delete old production and preview deployments you do not need, or turn on Deployment Protection for them.
4. Old `?id=` links were in browser history, and the first request of an old link still reaches Vercel's own request log. Ask users to choose **Settings, Make a new link**. The app suggests it too.

## 8. Moving old vaults

- There is no script and no big move. Each vault moves when its owner opens the old link. The old link keeps working until the owner makes a new one.
- Vaults nobody opens stay in the old format under `vault:<old id>`. The keys themselves are passwords, so choose a date, for example six months, tell people, and delete what is left.
- Old jobs had only a title and a date. They appear as "made before results were saved" and cannot be opened.
- Facts that were confirmed stay confirmed. Job titles, companies, schools, skills and names were never confirmed in the old version, so people are asked to confirm them once before they are used.

## 9. Pages that share one address

`docs/hardening/OLD-PAGES.md` says how to find them and what to do. Short version: leave them online, let their owners see and remove them, and do not delete them all at once.

## 10. Going back

**First choice: turn things off.** `PUBLISHING_ENABLED=false` stops publishing, `MAX_DAILY_GEMINI_CALLS=0` stops Gemini, `MAX_DAILY_NEW_VAULTS=0` stops new vaults. Each needs a redeploy. `/admin` can pause publishing at once.

**Full rollback** brings the old holes back and hides newer work:

1. Export the database as it is now, so that work done since the release is not lost.
2. Restore the backup into a new database and point production at it. The old code finds nothing for vaults that were moved.
3. In Vercel, promote the deployment from step 1.2. After a token rotation, give it working keys first.
4. Tell users: changes and links made after the release do not work until the new version is back.

Roll back only when people cannot open their work and it cannot be fixed within the day. A fix forward is safer in every other case.
