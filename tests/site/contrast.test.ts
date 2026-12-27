import fs from "node:fs"
import { describe, expect, it } from "vitest"

const css = fs.readFileSync("app/globals.css", "utf8")

function tokens(selector: string): Record<string, string> {
  const block = css.slice(css.indexOf(`${selector} {`)).split("\n}")[0]
  return Object.fromEntries([...block.matchAll(/--([a-z-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value]))
}

const light = tokens(":root")
const dark = { ...light, ...tokens(".dark") }

function luminance(theme: Record<string, string>, name: string): number {
  const alias = /^var\(--([a-z-]+)\)$/.exec(theme[name])
  if (alias) return luminance(theme, alias[1])
  const [L, C, h] = theme[name].slice(6, -1).split(" ").map(Number)
  const [a, b] = [C * Math.cos((h * Math.PI) / 180), C * Math.sin((h * Math.PI) / 180)]
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  const clamp = (value: number) => Math.min(1, Math.max(0, value))
  const red = clamp(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s)
  const green = clamp(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s)
  const blue = clamp(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

function contrast(theme: Record<string, string>, a: string, b: string): number {
  const [high, low] = [luminance(theme, a), luminance(theme, b)].sort((x, y) => y - x)
  return (high + 0.05) / (low + 0.05)
}

const surfaces = ["background", "card", "muted"]
const text = ["foreground", "muted-foreground", "primary", "supported", "caution", "destructive"]
const pairs: [string, string, number][] = [
  ...text.flatMap((name) => surfaces.map((surface): [string, string, number] => [name, surface, 4.5])),
  ["primary-foreground", "primary", 4.5],
  ["destructive-foreground", "destructive", 4.5],
  ["accent-foreground", "accent", 4.5],
  ["secondary-foreground", "secondary", 4.5],
  ["supported", "supported-soft", 4.5],
  ["caution", "caution-soft", 4.5],
  ["destructive", "removed-soft", 4.5],
  ["foreground", "caution-soft", 4.5],
  ["foreground", "removed-soft", 4.5],
  ["input", "card", 3],
  ["input", "background", 3],
  ["ring", "background", 3],
]

describe.each([["light", light], ["dark", dark]] as const)("%s colours", (_name, theme) => {
  it.each(pairs)("%s on %s reaches %s", (a, b, minimum) => expect(contrast(theme, a, b)).toBeGreaterThanOrEqual(minimum))
})
