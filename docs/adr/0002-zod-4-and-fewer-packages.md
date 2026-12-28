# ADR-0002: Move to Zod 4 and drop unused packages

Context: `pnpm audit` reported 105 advisories on 27 December 2026. Zod 3 has no patched release for one of them. Most of the others came from packages that no active page uses: `cheerio` (one legacy route), `recharts`, `react-day-picker`, `embla-carousel-react` and about 40 generated UI files.

Decision: update Next.js to 16.5.3 and Zod to 4, remove 36 unused packages and the UI files that needed them, and replace `cheerio` with the small text reader in `lib/security/page-text.ts`. Pin `vite` with an override, because `vitest` still allows an affected version.

Trade-offs: Zod 4 is a major update. Only the type of three helper functions changed, and all tests passed without edits to their checks. `page-text.ts` is simpler than a real HTML parser, but it only feeds plain text to prompts.

Reverse this if: `pnpm audit --audit-level high` reports 1 or more advisories that only a different major version fixes. Remove the `vite` override when `vitest` requires vite 8.3.7 or later on its own.
