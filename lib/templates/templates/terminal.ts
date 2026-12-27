import { html } from "../shared/escape"
import { about, bar, contact, education, experience, name, projects, skills, tagline } from "../shared/parts"
import { MONO } from "../shared/theme"
import type { Template } from "./template"

/** One terminal window, monospace all through. The prompts are drawn by CSS, so they are never read out or copied. */
export const terminal: Template = {
  theme: {
    mode: "dark",
    light: { bg: "#ecebe5", surface: "#fbfaf6", text: "#23231f", muted: "#5b5b53", line: "#cfcdc2" },
    dark: { bg: "#0a0c0f", surface: "#11151a", text: "#dbe2ea", muted: "#93a0ae", line: "#29313b" },
    body: `'JetBrains Mono', ${MONO}`,
    display: `'JetBrains Mono', ${MONO}`,
    fonts: ["JetBrains+Mono:wght@400;500;700"],
  },
  css: `:root{--wide:1000px}
body{font-size:.9375rem;line-height:1.7}
.wrap{padding-inline:clamp(10px,3vw,32px)}
main{padding-block:clamp(10px,3vw,40px) 0}
.window{border:1px solid var(--line);border-radius:12px;background:var(--surface);overflow:hidden}
.window .bar{padding:4px 6px 4px 18px;border-bottom:1px solid var(--line);font-size:.875rem}
.screen{padding:clamp(18px,4vw,44px)}
.name{font-weight:700;font-size:clamp(1.75rem,6.4vw,3.25rem);letter-spacing:-.03em}
.name.long{font-size:clamp(1.375rem,5vw,2.5rem)}
.name::before,.section h2::before{content:"> ";color:var(--accent)}
.name::after{content:"";display:inline-block;width:.55em;height:.9em;margin-left:.2em;vertical-align:-.08em;background:var(--accent)}
.tagline{margin-top:16px;max-width:44rem;font-size:1.0625rem}
.section{margin-top:40px}
.section h2{margin-bottom:14px;font-size:1.125rem;font-weight:700}
.content{padding-left:clamp(14px,2.4vw,22px);border-left:2px solid var(--line)}
.project h3,.role h3{font-size:1rem;font-weight:700;color:var(--accent)}
.project p,.role li{margin-top:4px}
.role ul{padding-left:0;list-style:none}
.role li{padding-left:2ch;text-indent:-2ch}
.role li::before{content:"- ";color:var(--muted)}
.skills{gap:4px 20px}
.skills li{padding:0;border:0}
@media (prefers-reduced-motion:no-preference){.name::after{animation:blink 1.2s steps(1) 6}@keyframes blink{50%{background:none}}}
@media print{.name::before,.name::after,.section h2::before{content:none!important}}`,
  body(page) {
    const blocks = [about(page), projects(page), experience(page), skills(page), education(page), contact(page)]
    return html`<main id="main-content" class="wrap"><div class="window grid">${bar(blocks)}<div class="screen">
<div class="intro">${name(page)}${tagline(page)}</div>
${blocks}</div></div></main>`
  },
}
