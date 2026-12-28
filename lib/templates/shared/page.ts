import type { ColorScheme } from "../../types"
import type { PageContent } from "./content"
import { html, httpsUrl, Html } from "./escape"
import { fontHref, themeCss, type Theme } from "./theme"
import type { PageExtras } from "./types"

/**
 * The only script on a page. It is constant, so its hash is too, and the publishing policy allows that hash alone.
 * Everything on the page is readable without it.
 */
export const PAGE_SCRIPT = `(function(){var b=document.querySelector(".mode"),r=document.documentElement;if(!b)return;b.hidden=false;b.addEventListener("click",function(){r.setAttribute("data-theme",r.getAttribute("data-theme")==="dark"?"light":"dark")})})()`

/** Ready for `script-src`. A test keeps it in step with PAGE_SCRIPT. */
export const PAGE_SCRIPT_CSP_HASH = "'sha256-CPqFRLOAc7Mk5vImEJ6mN41kyLmk+dw57WozIsRRWA4='"

const BASE_CSS = `*,*::before,*::after{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--text);font:400 1.0625rem/1.65 var(--body);-webkit-font-smoothing:antialiased;overflow-wrap:break-word}
h1,h2,h3,p,ul{margin:0}
h1,h2,h3{font-family:var(--display);line-height:1.2;overflow-wrap:anywhere;text-wrap:balance}
p,li{overflow-wrap:anywhere}
ul{padding:0}
ul[role="list"]{list-style:none}
a{color:var(--accent);text-underline-offset:.2em;text-decoration-thickness:1px}
a:hover{text-decoration-thickness:2px}
:focus-visible{outline:3px solid var(--accent);outline-offset:3px;border-radius:2px}
.skip{position:absolute;left:12px;top:-80px;z-index:9;padding:12px 18px;background:var(--accent);color:var(--on-accent);font-weight:600}
.skip:focus{top:12px}
.wrap{width:100%;max-width:var(--wide,1080px);margin-inline:auto;padding-inline:clamp(20px,5vw,48px)}
.bar{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:44px;font-size:.9375rem}
.bar ul{display:flex;flex-wrap:wrap;margin-inline:-10px}
.bar a{display:inline-flex;align-items:center;min-height:44px;padding-inline:10px;color:var(--muted);text-decoration:none}
.bar a:hover{color:var(--text);text-decoration:underline}
.mode{flex:none;align-self:flex-start;width:44px;height:44px;margin-left:auto;padding:0;border:0;background:none;color:var(--muted);cursor:pointer}
.mode span{display:block;width:18px;height:18px;margin:auto;border:2px solid;border-radius:50%;background:linear-gradient(90deg,currentColor 50%,transparent 50%)}
.mode:hover{color:var(--text)}
.name{font-size:clamp(2.5rem,8vw,4.5rem);line-height:1.05;letter-spacing:-.025em}
.name.long{font-size:clamp(1.875rem,6vw,3.5rem)}
.tagline{color:var(--muted);font-size:clamp(1.125rem,2.4vw,1.375rem);line-height:1.5;text-wrap:pretty}
.photo{position:relative;display:grid;place-items:center;flex:none;width:96px;height:96px;overflow:hidden;border-radius:50%;background:var(--soft);color:var(--accent);font:600 1.75rem/1 var(--display)}
.photo img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.section{min-width:0}
.content{min-width:0}
.prose{max-width:42rem;text-wrap:pretty}
.projects,.roles{display:grid;gap:28px}
.project,.role{min-width:0;max-width:46rem}
.project h3,.role h3{font-size:1.1875rem}
.project p,.role li{margin-top:8px}
.meta{display:flex;flex-wrap:wrap;gap:4px 16px;align-items:center;color:var(--muted);font-size:.9375rem}
.meta a,.contact a{display:inline-flex;align-items:center;min-height:44px}
.detail{color:var(--muted);font-size:.9375rem;margin-top:2px}
.role ul{padding-left:1.15em}
.role li::marker{color:var(--accent)}
.skills{display:flex;flex-wrap:wrap;gap:8px}
.skills li{padding:4px 12px;border:1px solid var(--line);border-radius:99px;font-size:.9375rem}
.contact{display:flex;flex-wrap:wrap;gap:0 24px}
.foot{display:flex;flex-wrap:wrap;gap:0 24px;padding-block:32px;color:var(--muted);font-size:.875rem;line-height:44px}
.foot a{color:inherit}
@media (prefers-reduced-motion:no-preference){html{scroll-behavior:smooth}a,button{transition:color .15s,background-color .15s,transform .15s}}
`

/** One plain light layout on paper for every template: the page order is the reading order, so a single column works. */
const PRINT_CSS = `@media print{
@page{margin:16mm}
:root{color-scheme:light!important}
*,*::before,*::after{position:static!important;float:none!important;width:auto!important;min-width:0!important;max-width:none!important;min-height:0!important;height:auto!important;aspect-ratio:auto!important;margin-inline:0!important;padding-inline:0!important;background:none!important;-webkit-text-fill-color:currentColor!important;color:#111!important;border-color:#bbb!important;border-radius:0!important;box-shadow:none!important;transform:none!important;animation:none!important;text-align:left!important}
.skip,.bar,.photo,.face,.foot,.deco{display:none!important}
body,main,header,.wrap,.grid,.intro,.skills,.contact,.section,.content,.projects,.roles,.project,.role{display:block!important;border:0!important;padding-block:0!important}
body{font-size:10.5pt;line-height:1.5}
.name,.name.long{font-size:24pt!important}
.intro,.who,.band{border:0!important;margin:0!important;padding-block:0!important}
.tagline{font:inherit!important;margin-top:4pt!important}
p,li,.prose{font-size:10.5pt!important;line-height:1.5!important}
h3{font-size:11pt!important}
.section{margin:14pt 0 0!important}
.section h2{font-size:13pt!important;margin:0 0 6pt!important;padding:0 0 3pt!important;border-bottom:1px solid #bbb!important;break-after:avoid}
.project,.role{margin:0 0 10pt!important;break-inside:avoid}
.role ul{padding-left:1.2em!important}
.meta a,.contact a{display:inline!important}
.skills li,.contact li{display:inline-block!important;border:0!important;padding:0!important;margin:0 12pt 0 0!important}
a[href^="https"]::after{content:" (" attr(href) ")";font-size:9pt;overflow-wrap:anywhere}
}`

const BUILD_ID = /^[a-f0-9]{8,64}$/
const PAGE_ID = /^[A-Za-z0-9_-]{1,64}$/

/** https, or this site's own address: a path, or localhost while developing. */
function reportHref(input: string | undefined): string | null {
  if (!input || /^\/\//.test(input)) return null
  if (/^\/[\w\-./?=&%]*$/.test(input) || /^http:\/\/localhost(:\d+)?\//.test(input)) return input
  return /^https:/i.test(input) ? httpsUrl(input) : null
}

function summary(page: PageContent): string {
  const text = page.tagline || page.about
  return text.length > 160 ? `${text.slice(0, 160).replace(/\s+\S*$/, "")}…` : text
}

function icon(page: PageContent, color: string): string {
  const letter = Array.from(page.name).find((char) => /[\p{L}\p{N}]/u.test(char))?.toUpperCase() ?? "P"
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='6' fill='${color}'/><text x='16' y='23' font-family='sans-serif' font-size='20' font-weight='700' text-anchor='middle' fill='#fff'>${letter}</text></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg).replace(/'/g, "%27")}`
}

export interface PageParts {
  page: PageContent
  theme: Theme
  scheme: ColorScheme
  iconColor: string
  css: string
  body: Html
  extras: PageExtras
}

export function document({ page, theme, scheme, iconColor, css, body, extras }: PageParts): string {
  const description = summary(page)
  const title = `${page.name} – Portfolio`
  const buildId = extras.buildId && BUILD_ID.test(extras.buildId) ? extras.buildId : ""
  const pageId = extras.pageId && PAGE_ID.test(extras.pageId) ? extras.pageId : ""
  const report = reportHref(extras.reportUrl)
  // Constants only: the policy of `html` does not apply inside <style> and <script>.
  const style = new Html(`<style>\n${themeCss(theme, scheme)}\n${BASE_CSS}${css}\n${PRINT_CSS}\n</style>`)
  const script = new Html(`<script>${PAGE_SCRIPT}</script>`)
  return html`<!DOCTYPE html>
<html lang="en" data-theme="${theme.mode}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="robots" content="${extras.indexable === true ? "index, follow" : "noindex, nofollow"}">
${description && html`<meta name="description" content="${description}">
<meta property="og:description" content="${description}">
`}<meta property="og:type" content="profile">
<meta property="og:title" content="${title}">
${buildId && html`<meta name="personaai-build" content="${buildId}">
`}${pageId && html`<meta name="personaai-page" content="${pageId}">
`}<link rel="icon" href="${icon(page, iconColor)}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${fontHref(theme)}">
${style}
</head>
<body>
<a class="skip" href="#main-content">Skip to main content</a>
${body}
<footer class="foot wrap"><span>Made with PersonaAI</span>${report && html`<a href="${report}">Report this page</a>`}</footer>
${script}
</body>
</html>
`.markup
}
