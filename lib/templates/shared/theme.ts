import type { ColorScheme } from "../../types"
import { getColorScheme } from "./utils"

/** Solid colours only, so the contrast of every pair can be worked out here and not by eye. */
export interface Palette {
  bg: string
  surface: string
  text: string
  muted: string
  line: string
  /** Extra backgrounds that carry text. They reach the CSS as --tint-1, --tint-2 and so on. */
  tints?: readonly string[]
}

/** Every field is a constant written in templates/. No user data reaches the CSS. */
export interface Theme {
  mode: "light" | "dark"
  light: Palette
  dark: Palette
  body: string
  display: string
  /** Google Fonts `family=` values. */
  fonts: readonly string[]
}

export const SANS = "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
export const SERIF = "Georgia, 'Times New Roman', serif"
export const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"

/** A little above the 4.5 that WCAG AA asks for, so rounding never lands below it. */
const READABLE = 4.6

type Rgb = [number, number, number]

function rgb(hex: string): Rgb {
  const n = Number.parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** `amount` of `a` over `b`. */
function mix(a: string, b: string, amount: number): string {
  const [from, to] = [rgb(a), rgb(b)]
  return `#${from.map((c, i) => Math.round(c * amount + to[i] * (1 - amount)).toString(16).padStart(2, "0")).join("")}`
}

function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((c) => {
    const s = c / 255
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrast(a: string, b: string): number {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y)
  return (high + 0.05) / (low + 0.05)
}

/** Moves a colour towards black or white in small steps until it reads on every given background. */
function readable(color: string, backgrounds: readonly string[], target = READABLE): string {
  const end = luminance(backgrounds[0]) > 0.18 ? "#000000" : "#ffffff"
  for (let step = 0; step <= 50; step++) {
    const candidate = mix(end, color, step / 50)
    if (backgrounds.every((background) => contrast(candidate, background) >= target)) return candidate
  }
  return end
}

const INK = "#0b0b0b"
const inkOn = (background: string): string => (contrast("#ffffff", background) >= READABLE ? "#ffffff" : INK)

/** The colours of one mode. `accent` is safe as text and as a button; `vivid` is the scheme colour for large blocks. */
export function modeColors(theme: Theme, mode: "light" | "dark", scheme: ColorScheme) {
  const { tints = [], ...base } = theme[mode]
  const { primary, secondary } = getColorScheme(scheme)
  const soft = mix(primary, base.bg, mode === "light" ? 0.12 : 0.16)
  const backgrounds = [base.bg, base.surface, soft, ...tints]
  const accent = readable(primary, backgrounds)
  // A few mid tones read badly under both black and white, so those get a little darker.
  const vivid = contrast(primary, INK) >= READABLE ? primary : readable(primary, ["#ffffff"])
  const deep = readable(secondary, ["#ffffff"], 7.5)
  return {
    ...base,
    text: readable(base.text, backgrounds, 7),
    muted: readable(base.muted, backgrounds),
    soft,
    accent,
    "on-accent": inkOn(accent),
    vivid,
    "on-vivid": inkOn(vivid),
    deep,
    "on-deep": "#ffffff",
    ...Object.fromEntries(tints.map((tint, i) => [`tint-${i + 1}`, tint])),
  }
}

const declare = (values: Record<string, string>): string => Object.entries(values).map(([name, value]) => `--${name}:${value}`).join(";")

export function themeCss(theme: Theme, scheme: ColorScheme): string {
  return `:root{--body:${theme.body};--display:${theme.display}}
[data-theme="light"]{color-scheme:light;${declare(modeColors(theme, "light", scheme))}}
[data-theme="dark"]{color-scheme:dark;${declare(modeColors(theme, "dark", scheme))}}`
}

export function fontHref(theme: Theme): string {
  return `https://fonts.googleapis.com/css2?${theme.fonts.map((family) => `family=${family}`).join("&")}&display=swap`
}
