import type { TemplateStyle } from "../types"

/** Kept free of the builders, so a picker in the browser can import it without pulling them in. */
export interface CatalogEntry {
  id: TemplateStyle
  label: string
  description: string
  /** Set when we no longer offer the template. It still builds, for saved applications and preferences. */
  hidden?: { reason: string }
}

/** In the order a picker should show them. The first one is the default. */
export const TEMPLATE_CATALOG: readonly CatalogEntry[] = [
  { id: "minimal-clean", label: "Minimal Clean", description: "White page, small headings in the margin, nothing in the way of the words" },
  { id: "split-editorial", label: "Split Editorial", description: "Your name on a deep coloured panel that stays in view, your work beside it" },
  { id: "swiss-editorial", label: "Swiss Editorial", description: "Strict grid, very heavy type and one band of colour" },
  { id: "typographic", label: "Typographic", description: "A huge serif name on warm paper, read like an essay. Shows no photo" },
  { id: "bento-grid", label: "Bento Grid", description: "Rounded tiles for each part, all in one overview" },
  { id: "pastel-creative", label: "Pastel Creative", description: "A soft colour for each part, round and friendly" },
  { id: "brutalist", label: "Brutalist", description: "Thick outlines, hard shadows and flat colour. Loud on purpose" },
  { id: "terminal", label: "Terminal", description: "One dark terminal window in monospace type. Shows no photo" },
  { id: "gradient-aurora", label: "Gradient Aurora", description: "Dark and centred, with a soft glow and a gradient name" },
  { id: "bold-portrait", label: "Bold Portrait", description: "Split layout with a large photo", hidden: { reason: "Needs a large portrait. We only have a small GitHub avatar, or no photo at all." } },
  { id: "designer-coder", label: "Designer & Coder", description: "Rounded tiles with wide type", hidden: { reason: "Its idea is to call the person a designer and a coder, which nobody confirmed." } },
  { id: "glassmorphism", label: "Glassmorphism", description: "Light and centred with a soft glow", hidden: { reason: "Too close to Gradient Aurora, and text on glass was hard to read." } },
  { id: "liquid-glass", label: "Liquid Glass", description: "Dark and centred with very round cards", hidden: { reason: "Too close to Gradient Aurora." } },
  { id: "cyberpunk-noir", label: "Cyberpunk Noir", description: "Terminal window in violet", hidden: { reason: "Glitch effects and film wording do not suit a page for an employer." } },
  { id: "spotlight-dark", label: "Spotlight Dark", description: "Minimal Clean, dark first", hidden: { reason: "Without the light that follows the mouse it is Minimal Clean in dark." } },
]

export const VISIBLE_TEMPLATES: readonly CatalogEntry[] = TEMPLATE_CATALOG.filter((entry) => !entry.hidden)
