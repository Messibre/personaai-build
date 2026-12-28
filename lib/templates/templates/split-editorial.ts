import { html } from "../shared/escape"
import { about, bar, contactLinks, education, experience, name, photo, projects, skills, tagline } from "../shared/parts"
import { SANS, SERIF } from "../shared/theme"
import type { Template } from "./template"

/** The person on a deep coloured panel that stays in view, the work on a calm page beside it. */
export const splitEditorial: Template = {
  theme: {
    mode: "light",
    light: { bg: "#fcfbf9", surface: "#f3f1ec", text: "#1d1c1a", muted: "#615e57", line: "#dedad1" },
    dark: { bg: "#161616", surface: "#212120", text: "#efede8", muted: "#a8a59d", line: "#373633" },
    body: `'IBM Plex Sans', ${SANS}`,
    display: `'IBM Plex Serif', ${SERIF}`,
    fonts: ["IBM+Plex+Sans:wght@400;500;600", "IBM+Plex+Serif:wght@400;500;600"],
  },
  css: `.side{padding:20px clamp(20px,5vw,48px) 32px;background:var(--deep);color:var(--on-deep)}
.side a,.side .mode,.side .tagline{color:var(--on-deep)}
.side a:hover,.side .mode:hover{color:var(--on-deep)}
.side :focus-visible{outline-color:var(--on-deep)}
.who{margin-top:28px}
.photo{margin-bottom:24px;background:var(--on-deep);color:var(--deep)}
.name{font-weight:500;font-size:clamp(2.5rem,8vw,4rem)}
.name.long{font-size:clamp(1.875rem,6.5vw,2.75rem)}
.tagline{margin-top:16px}
.side .contact{margin-top:20px}
.page{padding:20px clamp(20px,5vw,72px)}
.section{max-width:44rem;padding-block:32px}
.section+.section{border-top:1px solid var(--line)}
.section h2{margin-bottom:18px;font-size:1.625rem;font-weight:500}
#about .prose{font:400 1.25rem/1.6 var(--display)}
.project h3,.role h3{font-weight:600}
.foot{padding-inline:clamp(20px,5vw,72px)}
@media (min-width:980px){
body{background-image:linear-gradient(90deg,var(--deep) 38%,transparent 38%)}
.split{display:grid;grid-template-columns:38% 1fr}
.side{position:sticky;top:0;display:flex;flex-direction:column;height:100vh;padding-block:28px 40px;overflow-y:auto}
.who{margin-top:auto;padding-top:28px}
.photo{width:132px;height:132px;border-radius:4px}
.page{padding-block:48px}
.section:first-child{padding-top:0}
.foot{width:62%;max-width:none;margin:0 0 0 auto}
}`,
  body(page) {
    const blocks = [about(page), projects(page), experience(page), skills(page), education(page)]
    return html`<div class="split grid"><header class="side">${bar(blocks)}<div class="who">${photo(page)}${name(page)}${tagline(page)}${contactLinks(page)}</div></header>
<main id="main-content" class="page">
${blocks}</main></div>`
  },
}
