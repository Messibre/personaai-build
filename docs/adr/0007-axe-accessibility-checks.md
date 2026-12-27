# ADR-0007: axe-core for accessibility checks

Context: the task asks for WCAG 2.2 AA. Contrast, names, roles and labels break easily and nobody notices.

Decision: add `@axe-core/playwright` 4.14.1 as a development package. The browser tests run it on every screen in light and dark. It is never shipped to users.

Alternatives: Lighthouse (slower, a score instead of a list), writing our own checks (we would miss most rules).

Trade-offs: about 3 MB in development. It finds only a part of all problems, so it does not replace a person with a screen reader.

Reverse this if: it reports more than 2 false problems in 10 real changes.
