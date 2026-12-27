import type { TemplateStyle } from "../types"
import { pageContent } from "./shared/content"
import { document } from "./shared/page"
import { modeColors } from "./shared/theme"
import type { PageExtras, TemplateData } from "./shared/types"
import { bentoGrid } from "./templates/bento-grid"
import { brutalist } from "./templates/brutalist"
import { gradientAurora } from "./templates/gradient-aurora"
import { boldPortrait, cyberpunkNoir, designerCoder, glassmorphism, liquidGlass, spotlightDark } from "./templates/hidden"
import { minimalClean } from "./templates/minimal-clean"
import { pastelCreative } from "./templates/pastel-creative"
import { splitEditorial } from "./templates/split-editorial"
import { swissEditorial } from "./templates/swiss-editorial"
import type { Template } from "./templates/template"
import { terminal } from "./templates/terminal"
import { typographic } from "./templates/typographic"

export { e, safeUrl, safeImageSrc, safeColor } from "./shared/escape"
export { getColorScheme } from "./shared/utils"
export { PAGE_SCRIPT_CSP_HASH } from "./shared/page"
export { TEMPLATE_CATALOG, VISIBLE_TEMPLATES, type CatalogEntry } from "./catalog"
export type { PageExtras, TemplateData } from "./shared/types"

export const TEMPLATES: Record<TemplateStyle, Template> = {
  "bold-portrait": boldPortrait,
  "typographic": typographic,
  "split-editorial": splitEditorial,
  "pastel-creative": pastelCreative,
  "designer-coder": designerCoder,
  "minimal-clean": minimalClean,
  "brutalist": brutalist,
  "glassmorphism": glassmorphism,
  "terminal": terminal,
  "liquid-glass": liquidGlass,
  "cyberpunk-noir": cyberpunkNoir,
  "bento-grid": bentoGrid,
  "spotlight-dark": spotlightDark,
  "swiss-editorial": swissEditorial,
  "gradient-aurora": gradientAurora,
}

/** Pure: the same data and extras always give the same bytes. */
export function buildPortfolioHtml(data: TemplateData, extras: PageExtras = {}): string {
  const { template: id, colorScheme } = data.config
  const template = id !== "ai-generated" && Object.hasOwn(TEMPLATES, id) ? TEMPLATES[id] : minimalClean
  const page = pageContent(data)
  return document({
    page,
    theme: template.theme,
    scheme: colorScheme,
    iconColor: modeColors(template.theme, "light", colorScheme).deep,
    css: template.css,
    body: template.body(page),
    extras,
  })
}
