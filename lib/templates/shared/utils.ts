import type { ColorScheme } from "../../types"
import { COLOR_SCHEMES } from "../../types"

export function getColorScheme(scheme: unknown, fallbackScheme: ColorScheme = "ocean") {
  return typeof scheme === "string" && Object.hasOwn(COLOR_SCHEMES, scheme)
    ? COLOR_SCHEMES[scheme as ColorScheme]
    : COLOR_SCHEMES[fallbackScheme]
}
