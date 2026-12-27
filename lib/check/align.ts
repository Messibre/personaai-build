import { numberSupported, plainText, tokenize, type NumberToken, type Token, type WordToken } from "./tokens"
import { BUILD_KEY, LIMITERS, NEGATION_SUPPORT, NEGATORS, PASSIVE_BEFORE_LINK, PASSIVE_STARTS, PEOPLE_WITH, STRONG_VERBS, UNDOING, WHOLE, narrowerOf } from "./words"

/**
 * True words can be put together into something false: "Built an app to manage 300 beds" holds every word
 * of "I managed 300 beds". So a sentence is accepted only when it is one sentence of one fact, told in the
 * same order, and carries all of that fact. Nothing may be left out: "Worked as a doctor in a TV series" does
 * not support "I worked as a doctor", and no list of words can tell which part is safe to drop.
 * Everything else is refused, also when it is honest. The product then shows the fact itself.
 */

const overlaps = (a: ReadonlySet<string>, b: ReadonlySet<string>) => [...a].some((key) => b.has(key))

export function matches(word: WordToken, fact: WordToken): boolean {
  if (Object.hasOwn(STRONG_VERBS, word.text)) return STRONG_VERBS[word.text].includes(fact.text)
  if (Object.hasOwn(NEGATION_SUPPORT, word.text)) return NEGATION_SUPPORT[word.text].includes(fact.text)
  if (overlaps(word.keys, fact.keys)) return true
  const narrower = narrowerOf(word.text)
  return narrower !== undefined && overlaps(narrower, fact.keys)
}

/** A word, number or name that says something, with the small words and marks in front of it. */
interface Part {
  token: Extract<Token, { type: "word" | "number" | "name" | "symbol" }>
  before: string[]
}

/** Small words that may come and go. Every other one ("have", "am", "my", "we", "of", "for") has to be in the same place. */
const FREE = new Set(["a", "an", "the", "and", "also", "both", ",", "-", "(", ")", "/", "|", "·"])
const RELATIVE = new Set(["that", "which", "who", "is", "are", "was", "were"])
/** "Built with React" and "built using React" say the same. "Worked with Google" and "worked in Google" do not. */
const SAME_LINK: Record<string, string> = { using: "with", via: "with", into: "to", onto: "on" }

/** Also links between things, next to the ones in GLUE: "concerns about data loss" is not data loss. */
const MORE_LINKS = new Set(
  "about against during around between among under over above below behind near after before since until beyond toward towards despite outside inside along without up down off out like than because if unless although though however while when as".split(" "),
)

const isVerbForm = (token: Token) => token.type === "word" && (token.pastVerb || /(?:[^s]s|ing)$/.test(token.text))
const isDoing = (token: Token) => token.type === "word" && (token.pastVerb || (/.{2}ing$/.test(token.text) && !WHOLE.has(token.text)))
/** "doubled" and "halved" are read as numbers, but they are also what somebody did. */
const isPastDoing = (token: Token) => (token.type === "word" && token.pastVerb) || (token.type === "number" && /^(?:doubled|tripled|quadrupled|halved)$/.test(token.text))

function toParts(tokens: readonly Token[]): Part[] {
  const parts: Part[] = []
  let before: string[] = []
  for (const token of tokens) {
    if (token.type === "break" || (token.type === "word" && (token.glue || MORE_LINKS.has(token.text)))) before.push(token.text)
    else {
      parts.push({ token, before })
      before = []
    }
  }
  return parts
}

/** The small words that count in front of a part, in one spelling. */
function links(part: Part, before = part.before): string {
  return before
    .filter((word) => !FREE.has(word) && !(isVerbForm(part.token) && RELATIVE.has(word)))
    .map((word) => (Object.hasOwn(SAME_LINK, word) ? SAME_LINK[word] : word))
    .join(" ")
}

const NUMBER_WORDS = /^(?:twice|double[ds]?|doubling|tripled?|tripling|quadrupled?|half|halved|halving|tenfold|twofold|threefold)$/

/** "Twice a month" is not "doubled", and "10.000" may be ten or ten thousand, so those need the same form. */
function sameNumber(own: Extract<Token, { type: "number" }>, fact: Extract<Token, { type: "number" }>): boolean {
  const verbatim = (number: NumberToken, text: string) => NUMBER_WORDS.test(text) || /\d\.\d{3}(?!\d)/.test(number.raw)
  if (verbatim(own.number, own.text) || verbatim(fact.number, fact.text)) return own.text === fact.text
  return numberSupported(own.number, [fact.number])
}

function sameToken(own: Token, fact: Token): boolean {
  if (own.type === "word" && fact.type === "word") return matches(own, fact)
  if (own.type === "number" && fact.type === "number") return sameNumber(own, fact)
  return own.type === "symbol" && fact.type === "symbol" && own.text === fact.text
}

/** Leaving one of these out changes what happened, so the sentence has to say it too. */
const MUST_STAY = new Set<string>([...NEGATORS, ...UNDOING, ...PEOPLE_WITH, ...LIMITERS.flat()])
const CONDITIONS = new Set("but except unless if until although though however before after instead than versus like would will may might could should when while as".split(" "))

const wordsOf = (parts: readonly Part[]) => parts.flatMap((part) => [...part.before, part.token.text])

function keepsWarnings(own: readonly Part[], fact: readonly Part[]): boolean {
  const said = own.flatMap((part) => (part.token.type === "word" ? [part.token] : []))
  const small = new Set(wordsOf(own))
  return fact.every((part) => {
    if (part.before.some((word) => (CONDITIONS.has(word) || MUST_STAY.has(word)) && !small.has(word))) return false
    const { token } = part
    if (token.type !== "word" || !(MUST_STAY.has(token.text) || CONDITIONS.has(token.text))) return true
    return said.some((word) => matches(word, token) || (MUST_STAY.has(word.text) && LIMITERS.some((group) => group.includes(word.text) && group.includes(token.text))))
  })
}

/** Lines the sentence up with the fact from two given places on: every part, in order, with the same links, to the end. */
function lineUp(own: readonly Part[], fact: readonly Part[], ownAt: number, factAt: number): boolean {
  if (own.length - ownAt !== fact.length - factAt) return false
  return own.slice(ownAt).every((part, index) => sameToken(part.token, fact[factAt + index].token) && (index === 0 || links(part) === links(fact[factAt + index])))
}

const PRONOUN_START = new Set(["i", "it", "this", "a", "an", "the", "also", "and", "that", "which"])

const isBuild = (token: Token) => token.type === "word" && token.keys.has(BUILD_KEY)
const wasDone = (part: Part) => part.before.some((word) => ["was", "were", "been", "got"].includes(word))

/** Where the first thing named in the parts ends: the first part with a real link or a verb after it. */
function firstThing(fact: readonly Part[], from: number): number {
  let to = from
  while (to + 1 < fact.length && fact[to + 1].before.every((word) => word === "-") && !isDoing(fact[to + 1].token)) to += 1
  return to
}

/** How the sentence may begin, given how the fact begins. This is what keeps the main verb with the person who did it. */
function startsRight(own: readonly Part[], fact: readonly Part[], ownProject: boolean): boolean {
  const first = own[0]
  const start = first.before.filter((word) => word !== ",")
  const says = (word: string) => start.includes(word)
  const extra = start.filter((word) => !PRONOUN_START.has(word) && !["was", "is", "are", "were"].includes(word) && !fact[0].before.includes(word))
  if (extra.length > 0) return false

  const isNever = (parts: readonly Part[]) => parts.length > 1 && parts[0].token.text === "never" && isPastDoing(parts[1].token)
  if (isNever(own) || isNever(fact)) return isNever(own) && isNever(fact) && fact[0].before.length === 0 && lineUp(own, fact, 0, 0)

  const did = isPastDoing(fact[0].token)
  const passive = did && (wasDone(fact[0]) || PASSIVE_STARTS.has(fact[0].token.text) || (PASSIVE_BEFORE_LINK.has(fact[0].token.text) && fact.length > 1 && links(fact[1]) !== "") || (fact[1]?.before[0] === "by" && fact[1].token.type === "word" && !fact[1].token.text.endsWith("ing")))
  if (isPastDoing(first.token)) {
    if (did && !(says("it") || says("this") || says("that"))) {
      if (fact[0].before.some((word) => !["i", "also"].includes(word) && !wasDone(fact[0]))) return false
      // "Awarded a grant" is what was given to the person, not what they gave.
      return lineUp(own, fact, 0, 0) && (passive ? wasDone(first) || !says("i") : !wasDone(first))
    }
    // A description of the person's own project ("Token compiler with presets") may be told as "I built a ...".
    const described = ownProject && isBuild(first.token) && !did && !isDoing(fact[0].token) && own.length > 1 && !wasDone(first)
    return described && isThing(fact) && links(own[1]) === "" && lineUp(own, fact, 1, 0)
  }
  if (says("i")) return false
  if (says("was") || says("were")) return false
  if (did) {
    // "Built an app that sorts mail" may be told as "An app that sorts mail".
    if (!isBuild(fact[0].token) || passive || fact.length < 2 || links(fact[1]) !== "") return false
    return (links(first) === "" || first.before.every((word) => PRONOUN_START.has(word) && word !== "it" && word !== "this")) && lineUp(own, fact, 0, 1)
  }
  return lineUp(own, fact, 0, 0)
}

/** No verb of its own directly after the first thing: "Nurses use Epic" is not a thing somebody built. */
function isThing(fact: readonly Part[]): boolean {
  if (fact[0].before.some((word) => !FREE.has(word))) return false
  const end = firstThing(fact, 0)
  const next = fact[end + 1]
  if (/[^s]s$/.test(fact[0].token.text) && end > 0) return false
  return fact.slice(1, end + 1).every((part) => !/[^su]s$/.test(part.token.text) || part === fact[end]) && !(next && isPastDoing(next.token) && next.before.some((word) => word === "was" || word === "were"))
}

const SENTENCE_END = new Set([".", ";", "!", "?", ":"])

function sentences(tokens: readonly Token[]): Part[][] {
  const out: Token[][] = [[]]
  for (const token of tokens) {
    if (token.type === "break" && SENTENCE_END.has(token.text)) out.push([])
    else out[out.length - 1].push(token)
  }
  return out.map(toParts).filter((parts) => parts.length > 0)
}

const JOINS = (part: Part) => part.before.some((word) => word === "and" || word === ",") && part.before.every((word) => ["and", ",", "i", "also"].includes(word))

/** "Built X, cut Y and taught Z" is three things the person did. Only when nobody else can be the one who did them. */
function splitDone(parts: readonly Part[]): Part[][] {
  const out: Part[][] = [[]]
  parts.forEach((part, index) => {
    const others = parts.slice(0, index).some((item) => item.before.some((word) => ["that", "which", "who", "where", "to", "while", "when"].includes(word)))
    if (index > 0 && isPastDoing(parts[0].token) && isPastDoing(part.token) && JOINS(part) && !others) out.push([{ ...part, before: part.before.filter((word) => word === "i") }])
    else out[out.length - 1].push(part)
  })
  return out
}

/** Other honest orders of a description: "X built with Y" as "Built X with Y", and "GPU-accelerated X" as "X, GPU-accelerated". */
function tellings(parts: Part[]): Part[][] {
  const out = [parts]
  const end = firstThing(parts, 0)
  const verb = parts[end + 1]
  const thing = parts.slice(0, end + 1)
  const and = parts.slice(end + 1).findIndex((part) => isBuild(part.token) && isPastDoing(part.token) && part.before.length === 0)
  if (!isPastDoing(parts[0].token) && and >= 0) {
    const at = end + 1 + and
    const whole = parts.slice(0, at)
    if (whole.every((part) => links(part) === "" && !isPastDoing(part.token))) out.push([{ ...parts[at], before: [] }, ...whole, ...parts.slice(at + 1)])
  }
  if (!isPastDoing(parts[0].token) && thing.length > 2 && parts[1].before.join("") === "-" && parts[2].before.join("") !== "-" && (!verb || and >= 0)) {
    const at = and >= 0 ? end + 1 + and : parts.length
    out.push([{ ...parts[2], before: [] }, ...parts.slice(3, at), { ...parts[0], before: [","] }, parts[1], ...parts.slice(at)])
  }
  return out
}

/** LED lights are not something somebody led, and "set up" is something somebody did, while "setup" is a thing. */
const read = (text: string) => tokenize(text.replace(/\bLEDs?\b/g, "lightdiode").replace(/(^|\bI |\band |, )set up\b/gi, "$1configured"))

export interface AlignFact {
  text: string
  ownProject?: boolean
  kind?: string
}

/** "Could", "was" and the like make a statement out of a thing. */
const states = (part: Part) => [...part.before, part.token.text].some((word) => ["could", "was", "were", "is", "are", "did", "had"].includes(word))

/** Takes off "As a <title>, " or "At <company>, " in front and " at <company>" behind. Those names were approved for this fact. */
function withoutNames(parts: Part[], kinds: readonly string[]): Part[] | null {
  let out = parts
  const kindOf = (part: Part | undefined) => (part?.token.type === "name" ? kinds[part.token.index] : undefined)
  // "As a <title> at <company>, I ..." is the header of the job these facts belong to.
  if (kindOf(out[0]) === "title" && kindOf(out[1]) === "company" && out[0].before.includes("as") && out[1].before.join(" ") === "at") out = [out[0], ...out.slice(2)]
  const [head, second] = out
  const headKind = kindOf(head)
  if (headKind && second) {
    const only = head.before.filter((word) => !["a", "an", "the"].includes(word)).join(" ")
    const framed = (headKind === "title" && only === "as") || (headKind === "company" && only === "at")
    if (framed && (second.before[0] === "," || second.before[0] === "i")) out = [{ ...second, before: second.before.filter((word) => word !== ",") }, ...out.slice(2)]
    else if (headKind === "person" && only === "" && !second.before.includes(",")) out = [{ ...second, before: second.before.includes("i") ? ["mine"] : [...second.before, "i"] }, ...out.slice(2)]
    else if (headKind === "project" && only === "" && !second.before.includes(",")) out = [{ ...second, before: [...second.before, "it"] }, ...out.slice(2)]
  }
  const last = out.at(-1)
  if (last && out.length > 1 && kindOf(last) === "company" && last.before.join(" ") === "at") out = out.slice(0, -1)
  return out.some((part) => part.token.type === "name") || out.length === 0 ? null : out
}

interface Source {
  fact: number
  parts: Part[]
  ownProject: boolean
  kind?: string
  /** Which pieces of the fact this one tells. */
  pieces: string[]
}

function sourcesOf(facts: readonly AlignFact[]): { sources: Source[]; whole: string[][] } {
  const sources: Source[] = []
  const whole = facts.map((fact, index) =>
    sentences(read(plainText(fact.text))).flatMap((parts, at) => {
      const done = splitDone(parts)
      const names = done.map((_, piece) => `${at}.${piece}`)
      const add = (told: Part[], pieces: string[]) => tellings(told).forEach((telling) => sources.push({ fact: index, parts: telling, ownProject: fact.ownProject === true, kind: fact.kind, pieces }))
      add(parts, names)
      if (done.length > 1) done.forEach((piece, number) => add(piece, [names[number]]))
      return names
    }),
  )
  return { sources, whole }
}

/**
 * True when every part of the text is one sentence of one fact, told again, and every fact it uses is told to its end.
 * The next sentence of a fact may take the first one back. `marked` is the text with its approved names marked.
 */
export function tellsTheFacts(text: string, marked: string, kinds: readonly string[], facts: readonly AlignFact[]): boolean {
  const { sources, whole } = sourcesOf(facts)
  const backing = (parts: Part[]): Source[] => {
    // "I found X could not keep up" is how people answer "What was the hardest part?". It needs a whole statement after it.
    const [head, next] = parts
    if (next && head.token.text === "found" && head.before.join(" ") === "i") {
      const answer = [{ ...next, before: next.before.filter((word) => word !== "that") }, ...parts.slice(2)]
      const answered = sources.filter((source) => source.kind === "hard" && source.parts.some((part, index) => index > 0 && states(part)) && startsRight(answer, source.parts, false) && keepsWarnings(answer, source.parts) && answer.some(states))
      if (answered.length > 0) return answered
    }
    return sources.filter((source) => startsRight(parts, source.parts, source.ownProject) && keepsWarnings(parts, source.parts))
  }
  /** What backs each statement of the text, or null when one has nothing. */
  const statements = (all: Part[][]): Source[][] | null => {
    const out: Source[][] = []
    for (const parts of all) {
      const direct = backing(parts)
      const found = direct.length > 0 ? [direct] : splitDone(parts).length > 1 ? splitDone(parts).map(backing) : [[]]
      if (found.some((list) => list.length === 0)) return null
      out.push(...found)
    }
    return out
  }
  const tells = (all: Part[][]): boolean => {
    const found = all.length > 0 ? statements(all) : null
    if (!found) return false
    const told = facts.map((_, index) => new Set(found.flat().filter((source) => source.fact === index).flatMap((source) => source.pieces)))
    const complete = (fact: number) => whole[fact].every((piece) => told[fact].has(piece))
    return found.every((list) => list.some((source) => complete(source.fact)))
  }
  if (tells(sentences(read(text)))) return true
  const named = sentences(read(marked)).map((parts) => withoutNames(parts, kinds))
  return !named.includes(null) && tells(named.filter((parts) => parts !== null))
}
