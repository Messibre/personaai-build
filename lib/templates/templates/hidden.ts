import { SANS } from "../shared/theme"
import { bentoGrid } from "./bento-grid"
import { gradientAurora } from "./gradient-aurora"
import { minimalClean } from "./minimal-clean"
import { splitEditorial } from "./split-editorial"
import type { Template } from "./template"
import { terminal } from "./terminal"

/*
 * Templates we no longer offer. Saved applications can still name them, so each one is built on a
 * visible layout with its own colours and type. The reasons are in catalog.ts.
 */

export const boldPortrait: Template = {
  ...splitEditorial,
  theme: { ...splitEditorial.theme, body: `'Inter', ${SANS}`, display: `'Outfit', ${SANS}`, fonts: ["Inter:wght@400;500;600", "Outfit:wght@500;600;700"] },
  css: `${splitEditorial.css}
.name{font-weight:700}
.photo{width:180px;height:180px}
@media (min-width:980px){.photo{width:240px;height:240px}}`,
}

export const designerCoder: Template = {
  ...bentoGrid,
  theme: { ...bentoGrid.theme, display: `'Space Grotesk', ${SANS}`, fonts: [...bentoGrid.theme.fonts, "Space+Grotesk:wght@500;600;700"] },
}

export const spotlightDark: Template = { ...minimalClean, theme: { ...minimalClean.theme, mode: "dark" } }

export const glassmorphism: Template = { ...gradientAurora, theme: { ...gradientAurora.theme, mode: "light" } }

export const liquidGlass: Template = {
  ...gradientAurora,
  css: `${gradientAurora.css}
.project,.role{border-radius:32px}`,
}

export const cyberpunkNoir: Template = {
  ...terminal,
  theme: {
    ...terminal.theme,
    dark: { bg: "#09060f", surface: "#130d1d", text: "#efe6fb", muted: "#aa9cbf", line: "#3a2b52" },
  },
  css: `${terminal.css}
.window{border-color:var(--accent);border-radius:0}`,
}
