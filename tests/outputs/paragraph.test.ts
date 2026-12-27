import { describe, expect, it } from "vitest"
import { paragraph } from "@/lib/outputs/paragraph"

describe("paragraph", () => {
  it("puts a full stop between facts that have none, and changes nothing else", () => {
    expect(paragraph(["Built it in WebGL", "Moved from SVG", "Done."])).toBe("Built it in WebGL. Moved from SVG. Done.")
    expect(paragraph(["Asked “why?”", " ", "Cut 40%"])).toBe("Asked “why?” Cut 40%.")
    expect(paragraph(["Only one"])).toBe("Only one")
    expect(paragraph([])).toBe("")
  })
})
