import { html } from "../shared/escape"
import { about, bar, contact, education, experience, name, photo, projects, skills, tagline } from "../shared/parts"
import { SANS } from "../shared/theme"
import type { Template } from "./template"

/** A dark, centred page under a slow glow. The glow never gets brighter than --soft, which text is checked against. */
export const gradientAurora: Template = {
  theme: {
    mode: "dark",
    light: { bg: "#fbfbfe", surface: "#ffffff", text: "#16161f", muted: "#595968", line: "#e0e0ea" },
    dark: { bg: "#0a0a12", surface: "#14141f", text: "#f3f3f8", muted: "#a5a5b8", line: "#2a2a3a" },
    body: `'Inter', ${SANS}`,
    display: `'Outfit', ${SANS}`,
    fonts: ["Inter:wght@400;500;600", "Outfit:wght@500;600;700"],
  },
  css: `:root{--wide:1040px}
body{position:relative;overflow-x:hidden}
.glow{position:absolute;inset:0 0 auto;height:min(760px,100vh);z-index:-1;overflow:hidden;background:var(--bg)}
.glow::before{content:"";position:absolute;inset:-30% -20% 20%;background:radial-gradient(closest-side,var(--soft),transparent) 20% 0/70% 90% no-repeat,radial-gradient(closest-side,var(--soft),transparent) 90% 30%/60% 80% no-repeat}
.bar{padding-block:12px}
.intro{display:flex;flex-direction:column;align-items:center;padding-block:clamp(48px,11vw,136px) clamp(48px,9vw,104px);text-align:center}
.photo{width:116px;height:116px;margin-bottom:28px;outline:2px solid var(--accent);outline-offset:5px}
.name{padding-bottom:.08em;font-weight:700;font-size:clamp(3rem,10vw,6.5rem);background:linear-gradient(100deg,var(--text) 10%,var(--accent) 90%);-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent}
.name.long{font-size:clamp(2rem,7vw,4.25rem)}
.tagline{margin-top:20px;max-width:40rem}
.section{margin-top:clamp(56px,8vw,96px)}
.section h2{margin-bottom:28px;font-size:clamp(1.75rem,4vw,2.5rem);font-weight:600;text-align:center}
#about .prose{margin-inline:auto;font-size:1.1875rem;text-align:center}
.projects{gap:18px}
.project,.role{max-width:none;padding:clamp(22px,3vw,30px);border:1px solid var(--line);border-radius:20px;background:var(--surface)}
.project:hover{border-color:var(--accent)}
.project h3,.role h3{font-weight:600;font-size:1.3125rem}
.roles{gap:14px;max-width:820px;margin-inline:auto}
#experience .prose{margin:0 auto 24px}
.skills,.contact{justify-content:center}
.skills li{background:var(--surface)}
.contact{gap:12px}
.contact a{padding:6px 22px;border:1px solid var(--line);border-radius:99px;background:var(--surface);font-weight:500;text-decoration:none}
.contact a:hover{border-color:var(--accent)}
.foot{justify-content:center;margin-top:56px}
@media (min-width:760px){.projects{grid-template-columns:repeat(2,1fr)}.project:only-child,.project:last-child:nth-child(odd){grid-column:1/-1}}
@media (prefers-reduced-motion:no-preference){.glow::before{animation:drift 24s ease-in-out infinite alternate}@keyframes drift{to{transform:translate(6%,5%)}}}`,
  body(page) {
    const blocks = [about(page), projects(page), experience(page), skills(page), education(page), contact(page)]
    return html`<div class="glow deco" aria-hidden="true"></div>
<header class="wrap">${bar(blocks)}</header>
<main id="main-content" class="wrap">
<div class="intro">${photo(page)}${name(page)}${tagline(page)}</div>
${blocks}</main>`
  },
}
