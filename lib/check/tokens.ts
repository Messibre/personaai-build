import { GLUE, SAME_FORM, isPastVerb, keysOf } from "./words"

export interface NumberToken {
  raw: string
  value: number
  percent: boolean
  /** "" for a plain count. Times are compared in seconds and sizes in megabytes, so 420ms equals 0.42s. */
  unit: string
  factor: number
  bound: "" | "min" | "max" | "about"
  role: "" | "from" | "to" | "by"
}

/** break: punctuation. name: a confirmed name, already approved. symbol: anything the scanner has no rule for. */
export type Token =
  | { type: "word"; text: string; glue: boolean; keys: ReadonlySet<string>; pastVerb: boolean }
  | { type: "number"; text: string; number: NumberToken }
  | { type: "name"; text: string; index: number }
  | { type: "break"; text: string }
  | { type: "symbol"; text: string }

export type WordToken = Extract<Token, { type: "word" }>

const NAME_OPEN = "\uE000"
const NAME_CLOSE = "\uE001"

/** Invisible, control and private characters can hide or reorder text, so a sentence with one is never paraphrase. */
export function hasHiddenCharacters(text: string): boolean {
  return /[\p{Cc}\p{Cf}\p{Co}\p{Cn}\p{Cs}\p{Zl}\p{Zp}]/u.test(text.replace(/[\n\r\t]/g, " "))
}

/** One spelling for typographic variants. Words and numbers are left alone. */
export function plainText(text: string, form: "NFKC" | "NFC" = "NFKC"): string {
  return text
    .normalize(form)
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
}

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

/** Swaps whole, unbroken names for a mark. Single lower-case-able words must match case, so "Award" the project is not "award". */
export function markNames(text: string, names: readonly string[]): string {
  let out = plainText(text)
  const order = names.map((name, index) => ({ name: plainText(name), index })).sort((a, b) => b.name.length - a.name.length)
  for (const { name, index } of order) {
    if (name.length < 2) continue
    const flags = /[^\p{L}]/u.test(name) ? "giu" : "gu"
    out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}\\uE000])${escapeRegExp(name)}(?![\\p{L}\\p{N}\\uE001])`, flags), ` ${NAME_OPEN}${index}${NAME_CLOSE} `)
  }
  return out
}

const has = (table: object, key: string | undefined): boolean => key !== undefined && Object.hasOwn(table, key)

const SMALL: Record<string, number> = Object.fromEntries(
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen"
    .split(" ")
    .map((word, value) => [word, value]),
)
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 }
const SCALE: Record<string, number> = {
  hundred: 100, thousand: 1e3, million: 1e6, billion: 1e9, trillion: 1e12, dozen: 12,
  k: 1e3, m: 1e6, mn: 1e6, b: 1e9, bn: 1e9,
}
const TIMES: Record<string, readonly [number, string]> = {
  twice: [2, "x"], double: [2, "x"], doubled: [2, "x"], doubling: [2, "x"], doubles: [2, "x"],
  triple: [3, "x"], tripled: [3, "x"], tripling: [3, "x"], quadrupled: [4, "x"], quadruple: [4, "x"], tenfold: [10, "x"], twofold: [2, "x"], threefold: [3, "x"],
  half: [50, "%"], halved: [50, "%"], halving: [50, "%"],
}

/** unit -> [canonical unit, factor] */
const UNITS: Record<string, readonly [string, number]> = {
  "%": ["%", 1], percent: ["%", 1], x: ["x", 1], fold: ["x", 1],
  ms: ["s", 0.001], millisecond: ["s", 0.001], milliseconds: ["s", 0.001], msec: ["s", 0.001],
  s: ["s", 1], sec: ["s", 1], secs: ["s", 1], second: ["s", 1], seconds: ["s", 1],
  min: ["s", 60], mins: ["s", 60], minute: ["s", 60], minutes: ["s", 60],
  h: ["s", 3600], hr: ["s", 3600], hrs: ["s", 3600], hour: ["s", 3600], hours: ["s", 3600],
  day: ["day", 1], days: ["day", 1], week: ["week", 1], weeks: ["week", 1],
  month: ["month", 1], months: ["month", 1], year: ["month", 12], years: ["month", 12],
  kb: ["mb", 0.001], mb: ["mb", 1], gb: ["mb", 1e3], tb: ["mb", 1e6], pb: ["mb", 1e9],
  kilobytes: ["mb", 0.001], megabytes: ["mb", 1], gigabytes: ["mb", 1e3], terabytes: ["mb", 1e6], terabyte: ["mb", 1e6], gigabyte: ["mb", 1e3], megabyte: ["mb", 1],
  fps: ["fps", 1], hz: ["hz", 1], khz: ["hz", 1e3], mhz: ["hz", 1e6], px: ["px", 1],
  dollar: ["$", 1], dollars: ["$", 1], usd: ["$", 1], euro: ["€", 1], euros: ["€", 1], eur: ["€", 1], pound: ["£", 1], pounds: ["£", 1],
  km: ["km", 1], kg: ["kg", 1], miles: ["mile", 1], mile: ["mile", 1],
}

const BOUND_BEFORE: readonly (readonly [RegExp, NumberToken["bound"]])[] = [
  [/(?:\b(?:over|above|exceeding|at least|minimum of)|\b(?:more|greater) than)$/, "min"],
  [/(?:\b(?:up to|under|below|at most|within|nearly|almost|close to|just under)|\b(?:less|fewer) than)$/, "max"],
  [/(?:\b(?:about|around|roughly|approximately|approx\.?|some)|~)$/, "about"],
]

const SCANNER =
  /\uE000(\d+)\uE001|(?<![\p{L}\p{N}.])([$€£¥]\s?)?(\d{1,3}(?:[, ]\d{3})+(?![\d])(?:\.\d+)?|\d+(?:\.\d+)*)(\p{L}*)(\+)?(\s?%)?|([\p{L}\p{M}\p{N}_]+(?:'[\p{L}]+)?)|([.;:!?(),/|·-])|(\S)/gu

function word(text: string): Token {
  const clean = text.replace(/'s$/, "").replace(/'/g, "")
  return { type: "word", text: clean, glue: GLUE.has(clean), keys: keysOf(clean), pastVerb: isPastVerb(clean) }
}

function number(raw: string, value: number, unit = ""): Extract<Token, { type: "number" }> {
  const [canonical, factor] = UNITS[unit] ?? [unit, 1]
  return { type: "number", text: raw, number: { raw, value: value * factor, percent: canonical === "%", unit: canonical, factor, bound: "", role: "" } }
}

const wordAt = (tokens: readonly Token[], index: number): string | undefined => {
  const token = tokens[index]
  return token?.type === "word" ? token.text : undefined
}

/** Reads "twenty-five", "two dozen" and "one hundred and twenty". Returns the value and how many tokens it used. */
function readNumberWords(tokens: readonly Token[], start: number): { value: number; used: number } | null {
  let total = 0
  let current = 0
  let used = 0
  let seen = false
  for (let index = start; index < tokens.length; index += 1) {
    const text = wordAt(tokens, index)
    if (text === undefined) {
      if (seen && tokens[index].type === "break" && tokens[index].text === "-" && has(SMALL, wordAt(tokens, index + 1))) continue
      break
    }
    if (has(SMALL, text)) current += SMALL[text]
    else if (has(TENS, text)) current += TENS[text]
    else if (text.length > 2 && has(SCALE, text)) {
      const scale = SCALE[text]
      current = (current || 1) * scale
      if (scale >= 1000) {
        total += current
        current = 0
      }
    } else if (text === "and" && seen && current >= 100 && (has(SMALL, wordAt(tokens, index + 1)) || has(TENS, wordAt(tokens, index + 1)))) continue
    else break
    seen = true
    used = index - start + 1
  }
  return seen ? { value: total + current, used } : null
}

function readWords(tokens: Token[]): Token[] {
  const out: Token[] = []
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index]
    // The scale in "12 million" belongs to the 12, see joinUnits.
    if (token.type === "word" && !(out.at(-1)?.type === "number" && has(SCALE, token.text))) {
      const times = has(TIMES, token.text) ? TIMES[token.text] : undefined
      if (times) {
        out.push(number(token.text, times[0], times[1]))
        continue
      }
      const spelled = readNumberWords(tokens, index)
      if (spelled) {
        out.push(number(token.text, spelled.value))
        index += spelled.used - 1
        continue
      }
    }
    out.push(token)
  }
  return out
}

/** "12 million", "5 minutes", "3-year", "10-fold": the word after a number belongs to it. */
function joinUnits(tokens: Token[]): Token[] {
  const out: Token[] = []
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index]
    // "$2 million": the currency came first, the scale may still follow.
    const currency = token.type === "number" && /^[$€£¥]/.test(token.text) ? token.number.unit : ""
    if (token.type !== "number" || (token.number.unit !== "" && !currency)) {
      out.push(token)
      continue
    }
    let value = token.number.value
    let last = index
    const next = () => (tokens[last + 1]?.type === "break" && tokens[last + 1].text === "-" ? last + 2 : last + 1)
    const scale = wordAt(tokens, next())
    if (scale && scale.length > 1 && has(SCALE, scale)) {
      value *= SCALE[scale]
      last = next()
    }
    // "3 times faster" is a factor. "12,000 times a month" is a count.
    if (wordAt(tokens, next()) === "times" && /(?:er|more|less|as)$/.test(wordAt(tokens, next() + 1) ?? "")) {
      out.push(number(token.text, value, "x"))
      index = next()
      continue
    }
    const follower = tokens[next()]
    const unit = !currency && follower && follower.type !== "break" && (follower.text === "%" || follower.text.length > 1) && has(UNITS, follower.text) ? follower.text : ""
    if (unit) last = next()
    const joined = number(token.text, value, currency || unit)
    joined.number.bound = token.number.bound
    out.push(joined)
    index = last
  }
  return out
}

/** Text up to the number says whether it is a floor, a ceiling or a guess, and whether it is the start or the end of a change. */
function readContext(tokens: Token[]): Token[] {
  const boundWords = new Set<number>()
  tokens.forEach((token, index) => {
    if (token.type !== "number") return
    const before: string[] = []
    let at = index - 1
    // "under-12" has its bound on the other side of a hyphen.
    if (tokens[at]?.type === "break" && tokens[at].text === "-") at -= 1
    while (at >= 0 && before.length < 4 && (tokens[at].type === "word" || tokens[at].text === "~")) {
      before.unshift(tokens[at].text)
      at -= 1
    }
    let text = before.join(" ")
    if (/\b(?:a|the|only)$/.test(text)) text = text.replace(/ ?\b(?:a|the|only)$/, "")
    for (const [pattern, bound] of BOUND_BEFORE) {
      const match = text.match(pattern)
      if (!match) continue
      token.number.bound = bound
      const size = match[0].split(" ").length
      for (let step = 1; step <= size + 2; step += 1) {
        const target = tokens[index - step]
        if (target && match[0].split(" ").includes(target.text)) boundWords.add(index - step)
      }
      text = text.slice(0, match.index).trim()
      break
    }
    const role = text.match(/(?:^|\s)(from|to|by)$/)?.[1]
    if (role === "from" || role === "to" || role === "by") token.number.role = role
  })
  // "from 4.2 to 1.1 seconds": the first number has the unit of the second.
  let previous: Extract<Token, { type: "number" }> | undefined
  let gap = 0
  const kept = tokens.filter((_, index) => !boundWords.has(index))
  for (const token of kept) {
    if (token.type === "number") {
      if (previous && previous.number.unit === "" && token.number.unit !== "" && gap <= 1) {
        previous.number.value *= token.number.factor
        previous.number.unit = token.number.unit
        previous.number.percent = token.number.percent
      }
      previous = token
      gap = 0
    } else if (token.type === "word" && (token.text === "to" || token.text === "and" || token.text === "or")) gap += 1
    else if (!(token.type === "break" && token.text === "-")) previous = undefined
  }
  return kept
}

/** Splits text into words, numbers, names, punctuation and other symbols. Nothing is skipped: what is not understood is a symbol. */
export function tokenize(marked: string): Token[] {
  let text = plainText(marked).toLowerCase()
  for (const [pattern, replacement] of SAME_FORM) text = text.replace(pattern, replacement)

  const tokens: Token[] = []
  for (const match of text.matchAll(SCANNER)) {
    const [raw, name, currency, digits, suffix, plus, percent, letters, mark, symbol] = match
    if (name !== undefined) tokens.push({ type: "name", text: raw, index: Number(name) })
    else if (digits !== undefined) {
      const isVersion = digits.split(".").length > 2
      const known = !suffix || has(SCALE, suffix) || has(UNITS, suffix)
      if (isVersion || !known) {
        tokens.push(word(raw.trim()))
        continue
      }
      const value = Number(digits.replace(/[, ]/g, ""))
      const scale = suffix && has(SCALE, suffix) ? SCALE[suffix] : 1
      const unit = percent ? "%" : currency ? currency.trim() : suffix && !has(SCALE, suffix) ? suffix : ""
      // A dash that touches the number and nothing before it is a minus. "20-30" and "- 5 apps" are not.
      const minus = !/^\s/.test(raw) && /(?:^|[\s(])-$/.test(text.slice(0, match.index)) ? -1 : 1
      const token = number(raw.trim(), minus * value * scale, unit)
      if (plus) token.number.bound = "min"
      tokens.push(token)
    } else if (letters !== undefined) {
      const token = word(letters)
      // The last part of "GPU-accelerated" describes something. Nobody "accelerated" in it.
      const joined = text[match.index - 1] === "-" && /[\p{L}\p{N}]/u.test(text[match.index - 2] ?? "")
      tokens.push(joined && token.type === "word" ? { ...token, pastVerb: false } : token)
    } else if (mark !== undefined) tokens.push({ type: "break", text: mark })
    else if (symbol !== undefined) tokens.push({ type: "symbol", text: symbol })
  }
  return readContext(joinUnits(readWords(tokens)))
}

export function extractNumbers(text: string): NumberToken[] {
  return tokenize(text).flatMap((token) => (token.type === "number" ? [token.number] : []))
}

export function sameAmount(a: NumberToken, b: NumberToken): boolean {
  return a.unit === b.unit && Math.abs(a.value - b.value) <= Math.abs(b.value) * 1e-9
}

/** The sentence may drop "over" (100+ to 100), but may not add it, and may not drop "up to", "nearly" or "about". */
export function numberSupported(token: NumberToken, factNumbers: readonly NumberToken[]): boolean {
  return factNumbers.some((fact) => sameAmount(token, fact) && (token.bound === fact.bound || (token.bound === "" && fact.bound === "min")))
}
