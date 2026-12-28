import { html } from "../shared/escape"
import { about, bar, contact, education, experience, name, photo, projects, skills, tagline } from "../shared/parts"
import { SANS } from "../shared/theme"
import type { Template } from "./template"

/** Thick outlines, hard shadows, flat colour. Loud on purpose. */
export const brutalist: Template = {
  theme: {
    mode: "light",
    light: { bg: "#f3f0e7", surface: "#ffffff", text: "#0d0d0d", muted: "#4c4a44", line: "#0d0d0d" },
    dark: { bg: "#151515", surface: "#232323", text: "#f7f5ee", muted: "#bab7ae", line: "#f7f5ee" },
    body: `'Space Grotesk', ${SANS}`,
    display: `'Space Grotesk', ${SANS}`,
    fonts: ["Space+Grotesk:wght@400;500;700"],
  },
  css: `:root{--wide:1160px;--edge:3px solid var(--line)}
.bar{padding-block:12px;font-weight:700}
.bar a{color:var(--text)}
.box{padding:clamp(20px,4vw,40px);border:var(--edge);background:var(--surface);box-shadow:6px 6px 0 var(--line)}
.intro{display:flex;align-items:flex-end;justify-content:space-between;gap:28px;background:var(--vivid);color:var(--on-vivid)}
.intro>div{min-width:0}
.name{font-weight:700;font-size:clamp(2.75rem,10vw,7rem);line-height:.95;letter-spacing:-.05em}
.name.long{font-size:clamp(2rem,7vw,4.5rem)}
.tagline{margin-top:20px;max-width:34rem;color:inherit;font-weight:500}
.photo{width:clamp(96px,16vw,184px);height:clamp(96px,16vw,184px);border:var(--edge);border-radius:0}
.section{margin-top:clamp(40px,6vw,64px)}
.section h2{display:inline-block;margin-bottom:20px;padding:4px 14px;background:var(--text);color:var(--bg);font-size:1.5rem;font-weight:700}
#about .content{padding:clamp(20px,4vw,36px);border:var(--edge);background:var(--surface)}
#about .prose{font-size:1.1875rem}
.projects,.roles{gap:24px}
.project,.role{max-width:none;padding:24px;border:var(--edge);background:var(--surface)}
.project{box-shadow:6px 6px 0 var(--accent)}
.project h3,.role h3{font-size:1.375rem;font-weight:700}
.project>p,.role li{max-width:44rem}
.skills li{padding:6px 14px;border:var(--edge);border-radius:0;background:var(--surface);font-weight:700}
.contact{gap:12px}
.contact a{padding:8px 18px;border:var(--edge);background:var(--surface);color:var(--text);font-weight:700;text-decoration:none}
.contact a:hover{background:var(--text);color:var(--bg)}
.foot{margin-top:40px}
@media (min-width:760px){.projects{grid-template-columns:repeat(2,1fr)}.project:only-child,.project:last-child:nth-child(odd){grid-column:1/-1}}
@media (max-width:559px){.intro{flex-direction:column;align-items:flex-start}}`,
  body(page) {
    const blocks = [about(page), projects(page), experience(page), skills(page), education(page), contact(page)]
    return html`<header class="wrap">${bar(blocks)}</header>
<main id="main-content" class="wrap">
<div class="box intro"><div>${name(page)}${tagline(page)}</div>${photo(page)}</div>
${blocks}</main>`
  },
}
