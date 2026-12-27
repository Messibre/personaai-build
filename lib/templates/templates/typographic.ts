import { html } from "../shared/escape"
import { about, bar, contact, education, experience, name, projects, skills, tagline } from "../shared/parts"
import { SANS, SERIF } from "../shared/theme"
import type { Template } from "./template"

/** The words are the design: a very large serif name and a page that reads like an essay. No photo. */
export const typographic: Template = {
  theme: {
    mode: "light",
    light: { bg: "#faf6ef", surface: "#f2ece1", text: "#221d17", muted: "#665d51", line: "#d9cfbf" },
    dark: { bg: "#191612", surface: "#24201a", text: "#f4ede1", muted: "#b3a998", line: "#40392f" },
    body: `'Inter', ${SANS}`,
    display: `'Instrument Serif', ${SERIF}`,
    fonts: ["Inter:wght@400;500;600", "Instrument+Serif:ital@0;1"],
  },
  css: `:root{--wide:1120px}
.bar{padding-block:12px}
h1,h2,h3,.skills li{font-weight:400}
.intro{padding-block:clamp(32px,8vw,104px) clamp(40px,7vw,88px)}
.name{font-size:clamp(3.5rem,14vw,10.5rem);line-height:.95;letter-spacing:-.03em}
.name.long{font-size:clamp(2.5rem,9.5vw,6.5rem)}
.tagline{margin-top:clamp(20px,3vw,36px);max-width:44rem;font:italic 400 clamp(1.375rem,3vw,2rem)/1.35 var(--display)}
.section{padding-block:clamp(32px,5vw,64px);border-top:1px solid var(--line)}
.section h2{margin-bottom:24px;font-size:1.75rem;font-style:italic;color:var(--accent)}
#about .prose{max-width:52rem;font:400 clamp(1.375rem,2.8vw,2rem)/1.4 var(--display)}
.projects{gap:0}
.project{max-width:none;padding-block:28px;border-top:1px solid var(--line)}
.project:first-child{padding-top:0;border-top:0}
.project h3{font-size:clamp(1.875rem,4.4vw,3.25rem);line-height:1.05;letter-spacing:-.015em}
.project p{max-width:42rem}
.role h3{font-size:1.625rem}
.skills{gap:0 .35em;font:400 clamp(1.375rem,2.8vw,2rem)/1.4 var(--display)}
.skills li{padding:0;border:0;font-size:inherit}
.skills li:not(:last-child)::after{content:","}
#contact .contact{font:400 clamp(1.25rem,2.6vw,1.75rem)/1.4 var(--display)}
@media (min-width:860px){.section{display:grid;grid-template-columns:1fr 3fr;gap:48px}.section h2{margin:0}.project{display:grid;grid-template-columns:1fr 1fr;gap:0 48px}.project>h3{grid-row:span 2}.project>p:first-of-type{margin-top:4px}}`,
  body(page) {
    const blocks = [about(page), projects(page), experience(page), education(page), skills(page), contact(page)]
    return html`<header class="wrap">${bar(blocks)}</header>
<main id="main-content" class="wrap">
<div class="intro">${name(page)}${tagline(page)}</div>
${blocks}</main>`
  },
}
