import { html } from "../shared/escape"
import { about, bar, contact, education, experience, name, projects, skills, tagline } from "../shared/parts"
import { SANS } from "../shared/theme"
import type { Template } from "./template"

/** Strict grid, heavy sans, thick rules, and one full band of colour. */
export const swissEditorial: Template = {
  theme: {
    mode: "light",
    light: { bg: "#ffffff", surface: "#f4f4f4", text: "#0c0c0c", muted: "#565656", line: "#0c0c0c" },
    dark: { bg: "#0f0f0f", surface: "#1b1b1b", text: "#f6f6f6", muted: "#ababab", line: "#f6f6f6" },
    body: `'Archivo', 'Helvetica Neue', Helvetica, Arial, ${SANS}`,
    display: `'Archivo', 'Helvetica Neue', Helvetica, Arial, ${SANS}`,
    fonts: ["Archivo:wght@400;500;600;800"],
  },
  css: `:root{--wide:1280px}
.bar{padding-block:12px;font-weight:600}
.bar a{color:var(--text)}
.name{font-weight:800;font-size:clamp(3rem,13vw,10rem);line-height:.92;letter-spacing:-.05em}
.name.long{font-size:clamp(2.125rem,8.5vw,6.25rem)}
.intro{padding-block:clamp(28px,5vw,64px) clamp(28px,4vw,48px)}
.band{padding-block:clamp(28px,4vw,56px);background:var(--vivid);color:var(--on-vivid)}
.band .tagline{max-width:30ch;color:inherit;font-weight:600;font-size:clamp(1.5rem,3.6vw,2.75rem);line-height:1.18;letter-spacing:-.02em}
.section{margin-top:clamp(40px,6vw,80px);padding-top:16px;border-top:4px solid var(--line)}
.section h2{margin-bottom:24px;font-size:clamp(1.625rem,3vw,2.25rem);font-weight:800;letter-spacing:-.03em}
#about .prose{font-size:1.25rem;line-height:1.55}
.project h3,.role h3{font-size:1.375rem;font-weight:800;letter-spacing:-.015em}
.skills{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:0 24px}
.skills li{padding:10px 0;border:0;border-bottom:1px solid var(--line);border-radius:0;font-weight:600}
.contact{font-size:1.25rem;font-weight:600}
.foot{margin-top:clamp(40px,6vw,80px)}
@media (min-width:860px){.section{display:grid;grid-template-columns:repeat(12,1fr);column-gap:24px}.section h2{grid-column:span 4;margin:0}.content{grid-column:span 8}.projects,.roles{grid-template-columns:repeat(2,1fr);gap:40px 24px}.project:only-child,.role:only-child{grid-column:1/-1}}`,
  body(page) {
    const blocks = [about(page), projects(page), experience(page), skills(page), education(page), contact(page)]
    return html`<header class="wrap">${bar(blocks)}</header>
<main id="main-content">
<div class="wrap intro">${name(page)}</div>
${page.tagline ? html`<div class="band"><div class="wrap">${tagline(page)}</div></div>` : ""}
<div class="wrap">${blocks}</div></main>`
  },
}
