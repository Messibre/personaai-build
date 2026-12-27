import { html } from "../shared/escape"
import { about, bar, contact, education, experience, name, photo, projects, skills, tagline } from "../shared/parts"
import { SANS } from "../shared/theme"
import type { Template } from "./template"

/** Rounded tiles that grow to fill each row, so a missing part never leaves a hole. */
export const bentoGrid: Template = {
  theme: {
    mode: "light",
    light: { bg: "#eeeef1", surface: "#ffffff", text: "#17171b", muted: "#5b5b65", line: "#dcdce2" },
    dark: { bg: "#0e0e11", surface: "#1a1a1f", text: "#f1f1f4", muted: "#a2a2ad", line: "#303039" },
    body: `'Geist', ${SANS}`,
    display: `'Geist', ${SANS}`,
    fonts: ["Geist:wght@400;500;600;700"],
  },
  css: `:root{--wide:1200px}
.wrap{padding-inline:clamp(12px,3vw,32px)}
.bar{padding:8px 12px}
.tiles{display:flex;flex-wrap:wrap;gap:14px}
.tile,.section{flex:1 1 320px;min-width:0;padding:clamp(22px,3vw,32px);border-radius:24px;background:var(--surface)}
.intro{flex:3 1 460px;display:flex;flex-direction:column;justify-content:flex-end;min-height:clamp(220px,28vw,340px);background:var(--deep);color:var(--on-deep)}
.name{font-weight:700;font-size:clamp(2.5rem,7vw,4.75rem)}
.name.long{font-size:clamp(1.875rem,5.4vw,3.25rem)}
.tagline{margin-top:14px;max-width:36rem;color:inherit}
.face{flex:1 1 220px;position:relative;min-height:220px;padding:0;overflow:hidden}
.face .photo{position:absolute;inset:0;width:100%;height:100%;border-radius:0;font-size:4rem}
.section h2{margin-bottom:14px;font-size:1rem;font-weight:600;color:var(--accent)}
#about{flex:2 1 420px}
#about .prose{font-size:1.1875rem}
#projects{flex-basis:100%;padding:0;background:none}
#projects h2{margin:10px 0 12px 12px}
.projects{display:flex;flex-wrap:wrap;gap:14px}
.project{flex:1 1 340px;display:flex;flex-direction:column;max-width:none;padding:clamp(22px,3vw,32px);border-radius:24px;background:var(--surface)}
.project>p{max-width:44rem}
.project h3{font-size:1.375rem;font-weight:600;letter-spacing:-.015em}
.project .meta{margin-top:auto;padding-top:14px}
#experience{flex:2 1 480px}
.role h3{font-weight:600}
.skills li{border:0;background:var(--soft)}
#contact{background:var(--soft)}
.contact{font-weight:500}
@media (max-width:767px){.tile,.section,#about,#experience{flex-basis:100%}.face{min-height:0;aspect-ratio:4/3}}`,
  body(page) {
    const blocks = [about(page), skills(page), projects(page), experience(page), education(page), contact(page)]
    const face = photo(page)
    return html`<header class="wrap">${bar(blocks)}</header>
<main id="main-content" class="wrap"><div class="tiles grid">
<div class="tile intro">${name(page)}${tagline(page)}</div>
${face && html`<div class="tile face">${face}</div>`}${blocks}</div></main>`
  },
}
