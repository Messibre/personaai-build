import { html } from "../shared/escape"
import { about, bar, contact, education, experience, name, photo, projects, skills, tagline } from "../shared/parts"
import { SANS } from "../shared/theme"
import type { Template } from "./template"

/** Every part has its own soft colour, stacked like sheets of card. */
export const pastelCreative: Template = {
  theme: {
    mode: "light",
    light: { bg: "#fffdfa", surface: "#ffffff", text: "#2a2530", muted: "#5f5867", line: "#e6dfe8", tints: ["#ffe6db", "#dcf1e4", "#e9e2fb", "#fbf0c9", "#dcecfa"] },
    dark: { bg: "#1b181f", surface: "#28242e", text: "#f5f0f8", muted: "#bdb4c4", line: "#453e4d", tints: ["#442f28", "#233b2f", "#352e4d", "#3f3819", "#22374a"] },
    body: `'Plus Jakarta Sans', ${SANS}`,
    display: `'Outfit', ${SANS}`,
    fonts: ["Plus+Jakarta+Sans:wght@400;500;600", "Outfit:wght@500;600"],
  },
  css: `:root{--wide:1080px}
.wrap{padding-inline:clamp(12px,3vw,32px)}
.bar{padding:10px 14px}
.sheets{display:grid;gap:14px}
.intro{display:flex;flex-direction:column;align-items:center;padding:clamp(36px,7vw,80px) clamp(20px,5vw,56px);border-radius:36px;background:var(--soft);text-align:center}
.photo{width:136px;height:136px;margin-bottom:24px;border:6px solid var(--surface);background:var(--surface)}
.name{font-weight:600;font-size:clamp(2.625rem,8vw,5rem)}
.name.long{font-size:clamp(1.875rem,6vw,3.5rem)}
.tagline{margin-top:16px;max-width:38rem}
.section{padding:clamp(26px,5vw,52px) clamp(20px,5vw,56px);border-radius:36px}
.section h2{margin-bottom:20px;font-size:clamp(1.625rem,3vw,2.125rem);font-weight:600}
#about{background:var(--tint-4)}
#projects{background:var(--tint-3)}
#experience{background:var(--tint-1)}
#skills{background:var(--tint-2)}
#education{background:var(--tint-5)}
#contact{background:var(--soft)}
#about .prose{font-size:1.1875rem}
.projects{gap:14px}
.project{max-width:none;padding:26px;border-radius:24px;background:var(--surface)}
.project>p{max-width:44rem}
.project h3,.role h3{font-weight:600;font-size:1.3125rem}
.skills li{padding:7px 16px;border:0;background:var(--surface);font-weight:500}
.contact{gap:10px}
.contact a{padding:6px 20px;border-radius:99px;background:var(--surface);font-weight:600;text-decoration:none}
.contact a:hover{text-decoration:underline}
@media (min-width:760px){.sheets{grid-template-columns:repeat(2,1fr)}.sheets>*{grid-column:1/-1}.projects{grid-template-columns:repeat(2,1fr)}.project:only-child,.project:last-child:nth-child(odd){grid-column:1/-1}#skills:has(+#education),#skills+#education{grid-column:auto}}`,
  body(page) {
    const blocks = [about(page), projects(page), experience(page), skills(page), education(page), contact(page)]
    return html`<header class="wrap">${bar(blocks)}</header>
<main id="main-content" class="wrap"><div class="sheets grid">
<div class="intro">${photo(page)}${name(page)}${tagline(page)}</div>
${blocks}</div></main>`
  },
}
