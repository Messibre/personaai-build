export function e(str: unknown): string {
  if (typeof str !== "string") return ""
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

export const DATA_IMAGE = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/

/** The address as a browser reads it, or null when it is not https. Not escaped: use it with `html`. */
export function httpsUrl(input: unknown): string | null {
  if (typeof input !== "string") return null
  let raw = input.trim()
  if (!raw) return null
  // blog fields often come without a scheme ("mysite.com")
  if (!/^[a-z][a-z0-9+.-]*:/i.test(raw)) raw = "https://" + raw
  try {
    const url = new URL(raw)
    return url.protocol === "https:" ? url.href : null // blocks javascript:, data:, file:, http:
  } catch {
    return null
  }
}

export function safeUrl(input: unknown): string {
  return e(httpsUrl(input) ?? "#")
}

export function safeImageSrc(input: unknown): string {
  if (typeof input !== "string") return ""
  const v = input.trim()
  if (v.length < 3_000_000 && DATA_IMAGE.test(v)) return e(v) // uploaded photo
  return e(httpsUrl(v) ?? "")
}

export const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{3,8}$/

export function safeColor(color: unknown, fallback = "#0ea5e9"): string {
  if (typeof color === "string" && HEX_COLOR_REGEX.test(color.trim())) {
    return color.trim()
  }
  return fallback
}

/** Markup that is already safe. Only `html` makes it, so plain text can never pass for markup. */
export class Html {
  constructor(readonly markup: string) {}
}

export type HtmlValue = Html | string | null | undefined | false | readonly HtmlValue[]

function toMarkup(value: HtmlValue): string {
  if (value instanceof Html) return value.markup
  if (typeof value === "string") return e(value)
  if (value && typeof value === "object") return value.map(toMarkup).join("")
  return ""
}

/** Template tag that escapes every value put into it. Attribute values must stay in double quotes. */
export function html(strings: TemplateStringsArray, ...values: HtmlValue[]): Html {
  return new Html(strings.reduce((out, part, i) => out + toMarkup(values[i - 1]) + part))
}
