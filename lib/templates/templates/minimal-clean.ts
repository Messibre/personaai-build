import { html } from "../shared/escape"
import { about, bar, contactLinks, education, experience, name, photo, projects, skills, tagline } from "../shared/parts"
import { SANS } from "../shared/theme"
import type { Template } from "./template"

/** Quiet and quick to read: headings in a left margin, the text beside them. */
export const minimalClean: Template = {
  theme: {
    mode: "light",
    light: { bg: "#ffffff", surface: "#f7f7f5", text: "#191918", muted: "#5d5d58", line: "#e3e3de" },
    dark: { bg: "#141413", surface: "#1e1e1c", text: "#f0f0ec", muted: "#a5a59e", line: "#33332f" },
    body: `'Inter', ${SANS}`,
    display: `'Inter', ${SANS}`,
    fonts: ["Inter:wght@400;500;600;700"],
  },
  css: `:root{--wide:920px}
.bar{padding-block:12px}
.intro{display:flex;align-items:flex-start;justify-content:space-between;gap:20px 40px;padding-block:clamp(28px,6vw,72px) clamp(36px,6vw,64px)}
.intro>div{min-width:0}
.name{font-weight:700;font-size:clamp(2.25rem,6vw,3.5rem)}
.name.long{font-size:clamp(1.75rem,5vw,2.75rem)}
.tagline{margin-top:14px;max-width:38rem}
.contact{margin-top:14px;font-weight:500}
.section{padding-block:36px;border-top:1px solid var(--line)}
.section h2{margin-bottom:16px;font-size:1.0625rem;font-weight:600;line-height:1.65;color:var(--accent)}
.project h3,.role h3{font-size:1.0625rem;font-weight:600;line-height:1.65}
.project p,.role li{margin-top:4px}
@media (min-width:760px){.section{display:grid;grid-template-columns:150px 1fr;gap:40px}.section h2{margin:0}.photo{width:120px;height:120px}}
@media (max-width:479px){.intro{flex-direction:column-reverse}.photo{width:76px;height:76px}}`,
  body(page) {
    const blocks = [about(page), projects(page), experience(page), skills(page), education(page)]
    return html`<header class="wrap">${bar(blocks)}</header>
<main id="main-content" class="wrap">
<div class="intro"><div>${name(page)}${tagline(page)}${contactLinks(page)}</div>${photo(page)}</div>
${blocks}</main>`
  },
}
