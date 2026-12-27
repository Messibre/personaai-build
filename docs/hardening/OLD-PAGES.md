# Pages that share one address

For the site owner. Nothing here was run. No step in this file was done for you.

## What is wrong with them

Before `feat/hardening`, each vault had one Vercel project for all its jobs.
When a person published job B, the page that employer A had was replaced by it. The address stayed the same.
These pages also have no strict security headers and no report link.

New pages do not have this problem. Each job has its own project and address, and the new code never publishes to an old project.

## How to recognize one

| | Project name | Example |
|---|---|---|
| Old, shared | `portfolio-<name>-<8 characters, only 0-9 and a-f>` | `portfolio-alex-chen-1a2b3c4d` |
| New, one per job | `portfolio-<name>-<10 characters, 0-9 and a-z>` | `portfolio-alex-chen-k3v9q2mz7p` |

The old generator at `/legacy` could also make projects. Their names do not follow these two patterns, so check them by hand.

## Find them in the dashboard

1. Open the Vercel dashboard and choose the team that `VERCEL_TEAM_ID` points to.
2. Search the project list for `portfolio-`.
3. Keep the names that end in a dash and exactly 8 characters from `0-9a-f`.
4. Open a project. **Domains** shows the public address. **Deployments** shows how many times it was replaced. More than one production deployment means an earlier page was probably overwritten.

## Find them with the API

These calls only read. Use a token you made for this, set it in your shell, and delete the token when you are done.
Leave out `teamId` if the projects are in your personal account.

```sh
curl -s -H "Authorization: Bearer $VERCEL_TOKEN" \
  "https://api.vercel.com/v10/projects?search=portfolio-&limit=100&teamId=$VERCEL_TEAM_ID" \
  | jq -r '.projects[] | select(.name | test("^portfolio-.+-[0-9a-f]{8}$")) | [.name, (.targets.production.alias // [] | join(" "))] | @tsv'
```

If there are more than 100, the answer has `pagination.next`. Add `&from=<that value>` and call it again.

To see how often one page was replaced:

```sh
curl -s -H "Authorization: Bearer $VERCEL_TOKEN" \
  "https://api.vercel.com/v6/deployments?projectId=<project id>&target=production&limit=100&teamId=$VERCEL_TEAM_ID" \
  | jq '.deployments | length'
```

Treat the list as private. The addresses have people's names in them.

## What to do with them

1. **Do not delete them all at once.** People may have sent these addresses to employers.
2. When the owner of a page opens their old vault link, the app finds the page by the 8 characters and shows it under "Pages" as "Older shared page". They can remove it there. They cannot update it.
3. Tell people, if you can reach them: publish each job again to get its own address, send the new address, then remove the old page.
4. If a page must go now, for example after a report, use the admin page or `POST /api/admin/pages` with `{ "action": "take_down", "page": "<address>" }`. It works for old addresses too.
5. Pages whose owner never comes back: choose a date, put a notice on the site, and remove what is left after that date in the Vercel dashboard. This is your decision. The app never does it.

## Good to know

- An earlier version of an overwritten page still exists as an old deployment in the project, until your Vercel retention setting removes it. In the dashboard you can open it and see what employer A was sent. Removing the project removes all of them.
- The 8 characters come from the old vault id. They are not a password and cannot be turned back into one.
- The 8 characters are also the only proof that a vault owns an old page, and they are visible in the address. Somebody who can still create a vault in the old form with an id of their choice could make a matching one and remove that page. So the old `PUT /api/vault/<id>` route must be gone before people can open old vaults in the new version.
