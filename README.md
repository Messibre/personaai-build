# PersonaAI

**Put your work in once. Get a page, a resume and a note for each job. Nothing is invented.**

You add your real work from GitHub, a resume or by hand, and say which facts are true. Then you paste a job posting. PersonaAI writes for that job with those facts only, and shows the fact behind every sentence.

"Confirmed by you" means that you said it is true. PersonaAI does not verify it.

## How it works

1. **Your work** (`/start`, `/vault`): import or type, then keep, fix or remove one fact at a time.
2. **A job** (`/jobs/new`): paste the posting. See what fits and what is missing. Choose what to use.
3. **The result** (`/jobs/[id]`): a page, a resume and a note. Tap a sentence to see its fact or change it. Text that no fact supports is taken out, also when you wrote it.
4. **Publish** (`/pages`): each job has its own page and address. Update it or take it down at any time.

There are no accounts. A private link opens your work, like a house key. Nobody can recover a lost one.

The quick fit check (`/job-match`) compares a public GitHub profile with a posting and saves nothing for long.

## What to know

- The truth check compares words and then asks an AI. It is strict: it also refuses many honest rewordings and then shows your exact fact. It reads English only. Numbers: [docs/hardening/TRUTH.md](docs/hardening/TRUTH.md).
- A fact you confirm by mistake counts as true.
- The old generator at `/legacy` invents text. It is off in production.

## Run it

Needs Node.js 22 and pnpm.

```bash
pnpm install
cp .env.example .env.local   # set LLM_PROVIDER=mock to try it without any key
pnpm dev                     # http://localhost:3000

pnpm verify                  # lint, types, tests, boundaries
pnpm build && pnpm test:browser   # the whole flow in a real browser, with stand-in services
```

[.env.example](.env.example) explains every setting. Before you put it online, read [docs/RELEASE.md](docs/RELEASE.md).

## Where things are

| Folder | What |
|---|---|
| `app`, `components` | pages, routes and screens |
| `lib/vault`, `lib/kv`, `lib/session` | saved work, storage, private link |
| `lib/ingest`, `lib/questions` | getting facts in |
| `lib/check`, `lib/tailor`, `lib/applications` | writing for a job and checking it |
| `lib/publish`, `lib/templates`, `lib/outputs` | public pages, designs, resume and note |
| `lib/security`, `lib/llm` | limits, access, safe requests, Gemini |
| `docs/hardening`, `docs/adr` | how it works and why |

Contributor rules are in [AGENTS.md](AGENTS.md).

## License

MIT
