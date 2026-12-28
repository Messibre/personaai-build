# Template audit

A page speaks for a real person to an employer. So a template may show only what is in `TemplateData`, and may add only plain labels such as "Projects" or "Experience".

## Rules for every template

All 15 templates share one page shell (`lib/templates/shared/page.ts`), one set of blocks (`shared/parts.ts`) and one step that decides what may be shown (`shared/content.ts`). A template file holds only colours, fonts, CSS and the order of the blocks. So these rules hold for all of them:

| Rule | How | Test |
|---|---|---|
| Works under the publishing Content-Security-Policy | One constant inline script (its hash is exported as `PAGE_SCRIPT_CSP_HASH`), no outside script, no event handlers, no inline styles, no pictures except an upload or the GitHub avatar | `publishing-rules.test.ts` |
| Readable without JavaScript | The script only switches light and dark. Its button stays hidden until the script runs | `publishing-rules.test.ts` |
| Same input, same bytes | No date and no random value in the output | `publishing-rules.test.ts`, `golden.test.ts` |
| Not in search engines unless chosen | `noindex, nofollow` by default | `publishing-rules.test.ts` |
| Every value is escaped | The `html` tag escapes all text. CSS and script are constants | `publishing-rules.test.ts`, `style-isolation.test.ts`, `templates-security.test.ts` |
| Nothing unconfirmed | See the next table | `no-unsupported-claims.test.ts`, `no-mock-data.test.ts` |
| No heading for nothing, no link to a missing part, one h1, no skipped level | A block with no content renders nothing, and the menu is built from the blocks on the page | `content.test.ts`, `missing-data.test.ts` |
| WCAG AA contrast in light and dark, in all 8 colour schemes | Accent, muted and button colours are worked out from the scheme until they reach 4.6 to 1 on every background | `contrast.test.ts` |
| Print | One plain light column with link addresses, no menu, no photo | checked by eye |

There is no JSON-LD. Browsers treat it as data and a script policy does not block it, but it adds nothing on pages that ask not to be indexed, and it made a second `<script>` element.

## Claims removed from all templates

| What it said | Why it went |
|---|---|
| "Let's work together", "Have a project in mind… My inbox is open" | Says the person is looking for work or clients |
| Stars, forks, followers, repository counts | Not confirmed, and out of date soon after publishing |
| "A TypeScript project focused on …" | A sentence made up from repository topics |
| "What I'm doing now: focused on (target role)" | The target role is the job, not a fact about the person |
| "Developer", "TypeScript Dev" under the name | A job title guessed from languages |
| "Open Source", "Case Study", "Featured", "Selected Work", "Expertise", "Frameworks & Libraries" | A judgement or a guess in place of a plain label |
| "Updated (month, year)", "© (year)" | Nobody made that claim, and it changed the bytes of the same page |
| GitHub stats and streak pictures from other sites | Outside claims nobody checked, and a request to a third party for each visitor |
| Work and education read from raw resume text by pattern | Nobody confirmed it line by line. It could also publish a phone number |
| JSON-LD `knowsAbout`, "personal portfolio showcasing projects, skills, and experience" | Said more than the page did |
| Cutting long lists and text (first 6 highlights, first line of a description) | Dropped confirmed facts without telling anyone |

A role with a start date but no end date shows "From Aug 2022". It never says "Present".

## Templates

Before this change every template hid most of its content until a script from a CDN had run. Under the publishing policy that left near-empty pages. The table lists what was wrong on top of that.

| Template | State | What was wrong | What changed |
|---|---|---|---|
| minimal-clean | Visible, default | A full-screen top with a wide white bar of initials and almost nothing else | Name, tagline and contact links first, then headings in a left margin with the text beside them |
| split-editorial | Visible | Half a screen of empty box when there was no photo. Pale green text on beige | The name on a deep coloured panel that stays in view. Works with or without a photo |
| swiss-editorial | Visible | A giant loose first letter, section numbers that jumped from 01 to 04 | Strict 12-column grid, heavy type, one band of colour for the tagline |
| typographic | Visible | The word DEVELOPER in huge letters behind the photo | The person's own name is the large type. Essay layout on warm paper, no photo |
| bento-grid | Visible | Counters as tiles, holes in the grid when data was missing | Tiles grow to fill each row, so nothing leaves a hole |
| pastel-creative | Visible | A plain beige page with a thin, squeezed initials box | A soft colour for each part, rounded cards |
| brutalist | Visible | The page was mostly dark and empty. Counters and "Who Am I" | Thick outlines, hard shadows, a flat block of the scheme colour behind the name |
| terminal | Visible | Small code block that called the person a "Developer", then an empty page | The whole page is one terminal window. Prompts are drawn in CSS, so they are not read out or copied |
| gradient-aurora | Visible | "Developer" pill, moving bands behind text | Dark, centred, with a glow that never gets brighter than the colour text is checked against |
| bold-portrait | Hidden | Opened with "Hello." and no name. Needs a large portrait, and we only have a small GitHub avatar | Builds as the split layout with a larger photo |
| designer-coder | Hidden | Called every person a designer and a coder | Builds as the tile layout with other type |
| glassmorphism | Hidden | Too close to gradient-aurora. Text on glass was hard to read | Builds as gradient-aurora, light first |
| liquid-glass | Hidden | Too close to gradient-aurora | Builds as gradient-aurora with rounder cards |
| cyberpunk-noir | Hidden | Glitch effects and film wording do not suit an employer | Builds as terminal in violet |
| spotlight-dark | Hidden | Its one idea was a light that follows the mouse | Builds as minimal-clean, dark first |

Hidden templates are left out of `VISIBLE_TEMPLATES` (`lib/templates/catalog.ts`). They still build and pass every test, so saved applications and preferences keep working. Saved pages that named one of them get a new look the next time they are built.

## How it was looked at

All 15 were rendered with a full vault, a resume-only vault, a very small one, and one with a very long name, address and words, at 360, 390 and 1440 px under the real policy. Checked in the browser: no sideways scroll, no policy errors, menu links and button at least 44 px high, and the contrast of every piece of text in both modes and all 8 schemes. Web fonts were blocked, so the pictures in `docs/hardening/screenshots/templates/` show fallback fonts.
