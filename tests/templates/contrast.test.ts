import { describe, expect, it } from "vitest"
import { TEMPLATES } from "../../lib/templates"
import { contrast, modeColors } from "../../lib/templates/shared/theme"
import { COLOR_SCHEMES, type ColorScheme } from "../../lib/types"

const AA = 4.5

it("measures contrast as WCAG does", () => {
  expect(contrast("#ffffff", "#000000")).toBeCloseTo(21)
  expect(contrast("#767676", "#ffffff")).toBeCloseTo(4.54, 2)
})

describe("text and buttons reach WCAG AA in both modes and all colour schemes", () => {
  for (const [name, { theme }] of Object.entries(TEMPLATES)) {
    it(name, () => {
      for (const scheme of Object.keys(COLOR_SCHEMES) as ColorScheme[]) {
        for (const mode of ["light", "dark"] as const) {
          const colors: Record<string, string> = modeColors(theme, mode, scheme)
          const where = `${mode}/${scheme}`
          const backgrounds = ["bg", "surface", "soft", ...Object.keys(colors).filter((key) => key.startsWith("tint-"))]
          for (const background of backgrounds) {
            for (const text of ["text", "muted", "accent"]) {
              expect(contrast(colors[text], colors[background]), `${where}: ${text} on ${background}`).toBeGreaterThanOrEqual(AA)
            }
          }
          for (const fill of ["accent", "vivid", "deep"]) {
            expect(contrast(colors[`on-${fill}`], colors[fill]), `${where}: text on ${fill}`).toBeGreaterThanOrEqual(AA)
          }
          expect(contrast(colors.bg, colors.text), `${where}: inverted label`).toBeGreaterThanOrEqual(AA)
        }
      }
    })
  }
})
