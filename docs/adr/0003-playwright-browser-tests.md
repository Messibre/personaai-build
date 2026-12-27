# ADR-0003: Playwright for browser tests

Context: unit tests cannot show that a person can finish the flow, that a cookie is really hidden from scripts, or that a page fits a phone. The task asks for end-to-end proof in a real browser.

Decision: add `@playwright/test` 1.63.0 as a development package, pinned to one exact version. It is never shipped to users. Tests start the production build with `tests/browser/fakes.mjs`, which replaces GitHub, Gemini, Vercel and Upstash and refuses every other outside host.

Alternatives: Cypress (larger, weaker support for several tabs), Puppeteer (no test runner).

Trade-offs: CI must download one browser, about 150 MB, and runs some minutes longer.

Reverse this if: the browser job takes more than 15 minutes in CI, or more than 2 in 100 runs fail without a code change.
