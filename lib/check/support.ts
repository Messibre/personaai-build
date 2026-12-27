import type { Removed } from "@/lib/schemas/tailor"
import { matches, tellsTheFacts } from "./align"
import { hasHiddenCharacters, markNames, numberSupported, plainText, sameAmount, tokenize, type NumberToken, type Token, type WordToken } from "./tokens"
import {
  BUILD_KEY,
  CHANGE_VERBS,
  CHOICE_VERBS,
  KIND_WORDS,
  LIMITERS,
  NEGATORS,
  PEOPLE_WITH,
  REMOVING_VERBS,
  ROLE_NOUNS,
  SHRINKING_PREFIXES,
  STRONG_VERBS,
  TITLE_WORDS,
} from "./words"

export interface SupportFact {
  text: string
  /** A fact of kind "hard" answers "What was the hardest part?", so those words may appear. */
  kind?: string
  /** The person's own project: a description such as "Design token compiler" may be told as "I built a ...". */
  ownProject?: boolean
}

export interface AllowedNames {
  person?: string
  projects?: readonly string[]
  /** The confirmed title and company of the one job that every cited fact belongs to. */
  role?: { title: string; company: string }
  /** Tagline only. A label for the work wanted, never a job the person had. */
  jobTitle?: string
}

export interface Problem {
  reason: Extract<Removed["reason"], "unsupported" | "number_mismatch" | "changed_meaning">
  /** The word or number that has no support, when there is one. */
  detail?: string
}

/** Where a word stands: next to a negation, on the losing side of a comparison, before or after an event. */
type Side = "plain" | "against" | "unclear" | "before" | "after"

interface Placed {
  token: WordToken
  at: number
  side: Side
  /** The preposition directly in front, looking past small words and at most two describing words. */
  prep?: string
}

interface Clause {
  tokens: Token[]
  words: Placed[]
  numbers: { number: NumberToken; at: number }[]
}

interface FactClause extends Clause {
  fact: SupportFact
}

const PREPOSITIONS = new Set("at by from to into for with against in on across via of within through using".split(" "))
const DETERMINERS = new Set("a an the my our your his her its their this that these those".split(" "))
const CONFLICTS: Record<string, readonly string[]> = {
  from: ["to", "into", "for"],
  to: ["from", "by"],
  into: ["from"],
  for: ["by", "from", "against"],
  with: ["against", "for", "from", "to"],
  against: ["for", "with", "to", "by"],
}

const isBreak = (token: Token | undefined, marks: string) => token?.type === "break" && marks.includes(token.text)
const isWord = (token: Token | undefined, ...texts: string[]) => token?.type === "word" && texts.includes(token.text)

/** A change needs its "from ... to ...": "from" alone, as in "data from clinics", does not put anything on a losing side. */
function startsFromScope(tokens: readonly Token[], index: number): boolean {
  if (!isWord(tokens[index], "from")) return false
  const before = tokens.slice(Math.max(0, index - 8), index).some((token) => token.type === "word" && CHANGE_VERBS.has(token.text))
  return before && tokens.slice(Math.max(0, index - 8), index + 9).some((token) => isWord(token, "to", "into", "onto"))
}

function opensAgainst(tokens: readonly Token[], index: number): boolean {
  const token = tokens[index]
  if (token.type === "number") return token.number.value === 0
  if (token.type !== "word") return false
  if ((NEGATORS.has(token.text) && token.text !== "nofree") || token.text === "than") return true
  if (REMOVING_VERBS.has(token.text)) return !isWord(tokens[index + 1], "by")
  if (token.text === "over") return tokens.slice(Math.max(0, index - 5), index).some((entry) => entry.type === "word" && CHOICE_VERBS.has(entry.text))
  return startsFromScope(tokens, index)
}

const SCOPE_WORDS = 6
const SCOPE_END = new Set("but while so because then when which who".split(" "))
/** "Replaced X with Y" and "without X, with Y" stop there. "Not affiliated with X" does not. */
const SHORT_SCOPE_END = new Set("with to into by".split(" "))

function sides(tokens: readonly Token[]): Side[] {
  const out: Side[] = []
  let side: Side = "plain"
  let left = 0
  let long = false
  const ends = (text: string) => SCOPE_END.has(text) || (!long && SHORT_SCOPE_END.has(text))
  tokens.forEach((token, index) => {
    if (isBreak(token, ".;:!?()") || (token.type === "word" && ends(token.text) && (side === "against" || side === "unclear"))) side = "plain"
    else if ((side === "before" || side === "after") && isBreak(token, ",")) side = "plain"
    else if (side === "against" && (isBreak(token, ",") || isWord(token, "and"))) side = "unclear"
    out.push(side)
    if (token.type === "word" && !token.glue && side !== "plain") {
      left -= 1
      if (left <= 0) side = "plain"
    }
    if (opensAgainst(tokens, index)) {
      side = "against"
      left = SCOPE_WORDS
      long = isWord(token, "not", "never", "no", "nor", "neither", "none")
    } else if (isWord(token, "before", "after")) {
      side = token.type === "word" && token.text === "before" ? "before" : "after"
      left = SCOPE_WORDS
    }
  })
  // "dependency-free": the word in front is the missing thing.
  tokens.forEach((token, index) => {
    if (isWord(token, "nofree") && index >= 1) out[index - 1] = "against"
  })
  return out
}

function read(tokens: Token[]): Clause {
  const side = sides(tokens)
  const words: Placed[] = []
  const numbers: Clause["numbers"] = []
  tokens.forEach((token, at) => {
    if (token.type === "number") numbers.push({ number: token.number, at })
    if (token.type !== "word" || token.glue) return
    let prep: string | undefined
    let skipped = 0
    for (let back = at - 1; back >= 0 && skipped <= 2; back -= 1) {
      const previous = tokens[back]
      if (previous.type === "break" && previous.text !== "-") break
      if (previous.type === "word" && PREPOSITIONS.has(previous.text)) {
        prep = previous.text
        break
      }
      if (previous.type === "number") continue
      if (previous.type !== "word" || (previous.glue && !DETERMINERS.has(previous.text))) break
      // Past a verb the preposition belongs to something else: "by writing tests" is not "by tests".
      if (previous.pastVerb || previous.text === "before" || previous.text === "after" || (!previous.glue && previous.text.endsWith("ing"))) break
      if (!previous.glue) skipped += 1
    }
    words.push({ token, at, side: side[at], prep })
  })
  return { tokens, words, numbers }
}

function splitClauses(tokens: readonly Token[]): Token[][] {
  const out: Token[][] = [[]]
  for (const token of tokens) {
    if (isBreak(token, ".;!?")) out.push([])
    else out[out.length - 1].push(token)
  }
  return out.filter((clause) => clause.length > 0)
}

const problem = (reason: Problem["reason"], detail?: string): Problem => ({ reason, ...(detail ? { detail } : {}) })

/* ---------- numbers ---------- */

const contentBetween = (clause: Clause, from: number, to: number) => clause.words.filter((word) => word.at > from && word.at < to)

const PHRASE_GLUE = new Set(["of", "and", "or", "per"])

/** Where the noun phrase that starts here stops: at a preposition, a verb, "that" or punctuation. */
function phraseEnd(clause: Clause, start: number): number {
  let at = start
  for (; at < clause.tokens.length && at < start + 9; at += 1) {
    const token = clause.tokens[at]
    if (token.type === "break" && token.text !== "-") break
    if (token.type === "word" && (token.pastVerb || token.text === "before" || token.text === "after" || (token.glue && !DETERMINERS.has(token.text) && !PHRASE_GLUE.has(token.text)) || (/^(?:that|this|these|those)$/.test(token.text) && at > start))) break
  }
  return at
}

/** "12 nurses and 4 doctors" does not support "12 doctors": what a number counts must stand next to it in the fact too. */
function countsTheSame(sentence: Clause, index: number, fact: FactClause, factIndex: number): boolean {
  const own = sentence.numbers[index]
  const other = fact.numbers[factIndex]
  const ownEnd = Math.min(sentence.numbers[index + 1]?.at ?? Infinity, phraseEnd(sentence, own.at + 1), own.at + 4)
  const nextOther = fact.numbers[factIndex + 1]?.at ?? Infinity
  const previousOther = fact.numbers[factIndex - 1]?.at ?? -1
  const counted = contentBetween(sentence, own.at, ownEnd)
  const factWords = [
    ...contentBetween(fact, other.at, Math.min(nextOther, phraseEnd(fact, other.at + 1))),
    ...(other.number.unit ? contentBetween(fact, previousOther, other.at) : []),
  ]
  if (counted.length > 0 && !counted.every((word) => factWords.some((entry) => matches(word.token, entry.token)))) return false

  // "cut cost by 40%": the word in front of a change is what changed.
  if (own.number.role === "") return true
  let start = index
  while (start > 0 && sentence.numbers[start].number.role === "to" && sentence.numbers[start - 1].number.role === "from") start -= 1
  const subject = contentBetween(sentence, sentence.numbers[start - 1]?.at ?? -1, sentence.numbers[start].at).at(-1)
  if (!subject || subject.token.pastVerb) return true
  let factStart = factIndex
  while (factStart > 0 && fact.numbers[factStart].number.role === "to" && fact.numbers[factStart - 1].number.role === "from") factStart -= 1
  const near = [
    ...contentBetween(fact, fact.numbers[factStart - 1]?.at ?? -1, fact.numbers[factStart].at),
    ...(other.number.role === "" ? factWords : []),
  ]
  return near.some((entry) => matches(subject.token, entry.token))
}

function rolesAgree(sentence: Clause, index: number, fact: NumberToken): boolean {
  const { role } = sentence.numbers[index].number
  if (role !== "" && fact.role !== "") return role === fact.role
  // "Load time of 4.2s" is not what "from 4.2s to 1.1s" says, unless the other end of the change follows.
  if (role === "" && fact.role === "from") return sentence.numbers[index + 1]?.number.role === "to"
  return true
}

function checkNumbers(sentence: Clause, facts: readonly FactClause[]): Problem | null {
  for (let index = 0; index < sentence.numbers.length; index += 1) {
    const { number } = sentence.numbers[index]
    const found = facts.some((fact) =>
      fact.numbers.some(
        (entry, factIndex) =>
          sameAmount(number, entry.number) &&
          numberSupported(number, [entry.number]) &&
          rolesAgree(sentence, index, entry.number) &&
          countsTheSame(sentence, index, fact, factIndex),
      ),
    )
    if (!found) return problem("number_mismatch", number.raw)
  }
  return null
}

/* ---------- words ---------- */

/** "Built a mobile app" does not support "Built mobile apps", but "a hospital scheduling tool" is "for hospitals". */
function onlyOneInFact(word: WordToken, fact: Placed, clause: Clause): boolean {
  const plural = /[^su]s$/.test(word.text) && !/[^su]s$/.test(fact.token.text)
  // "Handles" next to "handling" is a verb, not more than one handle.
  if (!plural || fact.token.pastVerb || word.pastVerb || fact.token.text.endsWith("ing")) return false
  const next = clause.tokens[fact.at + 1]
  if (next?.type === "word" && !next.glue && !next.pastVerb) return false
  if (isBreak(next, "-")) return false
  return clause.tokens.slice(Math.max(0, fact.at - 4), fact.at).some((token) => isWord(token, "a", "an", "the", "my", "this") || (token.type === "number" && token.number.value === 1 && !token.number.unit))
}

function sideAgrees(own: Side, fact: Side, sentence: Clause): boolean {
  if (own === fact || own === "unclear") return true
  // What came first did happen, so it may be told alone. What came "before" something may have been said of a plan.
  if (fact === "after" && own === "plain") return !sentence.tokens.some((token) => isWord(token, "before", "after"))
  return own === "against" && fact === "unclear"
}

function prepAgrees(own: Placed, sentence: Clause, fact: Placed, clause: FactClause): boolean {
  if (!own.prep || own.prep === fact.prep) return true
  if (own.token.pastVerb || own.token.text === "before" || own.token.text === "after") return true
  if (own.prep === "at") return false
  if (own.prep === "by") {
    // "Adopted by the clinic" and "The clinic adopted" say the same.
    const verb = sentence.words.filter((word) => word.at < own.at && word.token.pastVerb).at(-1)
    const inFact = verb && clause.words.find((word) => matches(verb.token, word.token))
    const doer = inFact ? doerOf(clause, inFact.at) : null
    return own.token.text.endsWith("ing") || (doer?.some((token) => matches(own.token, token)) ?? false)
  }
  // In "for a cardboard tunnel" the "for" belongs to the tunnel.
  const next = sentence.tokens[own.at + 1]
  if (next?.type === "word" && !next.glue && !next.pastVerb) return true
  return !(fact.prep && CONFLICTS[own.prep]?.includes(fact.prep))
}

function lostPrefix(own: Placed, ownClause: Clause, fact: Placed, clause: Clause): boolean {
  let at = fact.at - 1
  if (isBreak(clause.tokens[at], "-")) at -= 1
  const prefix = clause.tokens[at]
  if (prefix?.type !== "word" || !SHRINKING_PREFIXES.has(prefix.text)) return false
  return !ownClause.words.some((word) => word.token.text === prefix.text && word.at < own.at)
}

interface Support {
  clause: FactClause
  word: Placed
}

function supportFor(own: Placed, sentence: Clause, facts: readonly FactClause[]): { list: Support[]; meaning: boolean } {
  let meaning = false
  const list: Support[] = []
  for (const clause of facts) {
    for (const word of clause.words) {
      if (!matches(own.token, word.token)) continue
      meaning = true
      if (!sideAgrees(own.side, word.side, sentence) || !prepAgrees(own, sentence, word, clause)) continue
      if (onlyOneInFact(own.token, word, clause) || lostPrefix(own, sentence, word, clause)) continue
      list.push({ clause, word })
    }
  }
  return { list, meaning }
}

const LIMITER_SETS = LIMITERS.map((group) => new Set(group))

function limitersIn(clause: Clause): number[] {
  return LIMITER_SETS.flatMap((group, index) => (clause.words.some((word) => group.has(word.token.text)) ? [index] : []))
}

/** "I used Python to ..." is what "with Python" says. "Used by" is about users and needs its own fact. */
function saysUsing(own: Placed, sentence: Clause, facts: readonly FactClause[]): boolean {
  if (!/^use[sd]?$/.test(own.token.text) || own.side !== "plain") return false
  const next = sentence.words.find((word) => word.at > own.at)
  const direct = sentence.tokens.slice(own.at + 1, next?.at).every((token) => token.type === "word" && DETERMINERS.has(token.text))
  return next !== undefined && direct && facts.some((clause) => clause.words.some((word) => ["with", "using", "via", "in"].includes(word.prep ?? "") && matches(next.token, word.token)))
}

/** The work was shared: "We cut ...", "Our team ...", "with two colleagues". */
function isShared(clause: Clause): boolean {
  const start = clause.tokens.slice(0, 2).map((token) => token.text).join(" ")
  if (/^(?:we|our team|my team|the team|team|together|teamed)\b/.test(start) && !/^team (?:lead|leader|manager)\b/.test(start)) return true
  return clause.words.some((word) => PEOPLE_WITH.has(word.token.text) && word.prep === "with")
}
const mentionsOthers = (clause: Clause) =>
  clause.tokens.some((token) => token.type === "word" && (["we", "our", "us", "together"].includes(token.text) || PEOPLE_WITH.has(token.text)))

/** A description with no verb of its own ("Design token compiler with presets"). The person built it. */
function isDescription(clause: FactClause): boolean {
  const first = clause.words[0]
  if (!first || first.token.pastVerb || isShared(clause) || clause.tokens.some((token) => isWord(token, "i"))) return false
  return !/(?:[^s]s|ing)$/.test(first.token.text) || clause.words[1]?.token.pastVerb === false
}

/* ---------- who did it ---------- */

const HAPPENS_TO = new Set(["fell", "dropped", "decreased", "grew", "rose", "increased", "doubled"])
const PARTICIPLE_FOLLOWERS = ["with", "by", "in", "using", "for", "to", "on", "from", "via", "at", "across", "as", "into", "onto"]
const HELPING = new Set("is are was were be been being am has have had do does did also then not never co".split(" "))

/** Content words in front of the verb in its clause: the one who did it. Null when the clause says "I" or starts with the verb. */
function doerOf(clause: Clause, at: number): WordToken[] | null {
  let back = at - 1
  while (back >= 0) {
    const token = clause.tokens[back]
    if (token.type !== "word" || !(HELPING.has(token.text) || token.text.endsWith("ly"))) break
    back -= 1
  }
  if (back < 0) return null
  // "a bug that caused orders to double": the bug did it, not the person.
  if (isWord(clause.tokens[back], "that", "which", "who")) {
    const antecedent = clause.words.filter((word) => word.at < back).at(-1)
    return antecedent ? [antecedent.token] : null
  }
  if (isWord(clause.tokens[back], "i", "we") || clause.tokens[back].type === "name") return null
  // A comma starts a new part with its own doer, unless the verb itself follows it: "I wrote X, cut Y".
  const comma = clause.tokens.slice(0, back + 1).findLastIndex((token) => isBreak(token, ","))
  const from = comma < back ? comma + 1 : 0
  const firstVerb = clause.words.find((word) => word.token.pastVerb && word.at >= from)?.at ?? at
  const start = clause.tokens.slice(from, Math.min(firstVerb, at))
  if (start.some((token) => isWord(token, "i", "we") || token.type === "name")) return null
  if (start.some((token, index) => isWord(token, "team") && isWord(start[index - 1], "our"))) return null
  const doers = start.flatMap((token) => (token.type === "word" && !token.glue && !token.text.endsWith("ly") ? [token] : []))
  return doers.length > 0 ? doers : null
}

const isPassive = (clause: Clause, at: number) => {
  for (let back = at - 1; back >= Math.max(0, at - 3); back -= 1) if (isWord(clause.tokens[back], "is", "are", "was", "were", "been", "being", "be")) return true
  return false
}

/** "adopted by 45 teams", but not "grew by 40%" or "saved time by caching". */
function saysByWhom(clause: Clause, at: number): boolean {
  if (!isWord(clause.tokens[at + 1], "by")) return false
  const next = clause.tokens[at + 2]
  if (next?.type === "name") return false
  if (next?.type === "number") return next.number.unit === ""
  return !(next?.type === "word" && next.text.endsWith("ing"))
}

/** "The hospital saved $2M" is not "I saved $2M", and "Mentored engineers" is not "Engineers mentored". */
function wrongDoer(sentence: Clause, own: Placed, list: readonly Support[]): boolean {
  if (!own.token.pastVerb) return false
  const verbs = list.filter((entry) => entry.word.token.pastVerb)
  if (verbs.length === 0) {
    // "The firmware runs for months" does not say "I ran for months", and "GPU-accelerated" does not say "I accelerated".
    return doerOf(sentence, own.at) === null && !isPassive(sentence, own.at) && list.every((entry) => entry.word.token.text === own.token.text || (entry.word.token.text.endsWith("s") && doerOf(entry.clause, entry.word.at) !== null))
  }
  const participle = (clause: Clause, at: number) => isWord(clause.tokens[at + 1], ...PARTICIPLE_FOLLOWERS)
  const byWhom = saysByWhom(sentence, own.at)
  if (!byWhom && verbs.every((entry) => saysByWhom(entry.clause, entry.word.at))) return true
  if (byWhom && verbs.every((entry) => !saysByWhom(entry.clause, entry.word.at) && doerOf(entry.clause, entry.word.at) === null)) return true

  const doer = doerOf(sentence, own.at)
  if (doer === null) {
    if (isPassive(sentence, own.at)) return false
    return verbs.every((entry) => doerOf(entry.clause, entry.word.at) !== null && !(own.token.keys.has(BUILD_KEY) && entry.clause.fact.ownProject && participle(entry.clause, entry.word.at)))
  }
  // "Waste fell" is what happened to the waste in "Reduced waste", so it has no doer to compare.
  if (participle(sentence, own.at) || isPassive(sentence, own.at) || HAPPENS_TO.has(own.token.text)) return false
  // "Refactored X; Priya designed Y" does not say Priya refactored X.
  if (verbs.every((entry) => doerOf(entry.clause, entry.word.at) === null && !doer.some((token) => entry.clause.words.some((word) => matches(token, word.token))))) return true
  return verbs.every((entry) => {
    const factDoer = doerOf(entry.clause, entry.word.at)
    if (factDoer?.some((token) => doer.some((word) => matches(word, token)))) return false
    return entry.clause.words.some((word) => word.at > entry.word.at && doer.some((token) => matches(token, word.token)))
  })
}

/** In "wrote firmware tests" the tests were written. Without them, "wrote firmware" is another claim. */
function describesMore(entry: Placed, clause: Clause, sentence: Clause): boolean {
  const next = clause.words.find((word) => word.at === entry.at + 1)
  return next !== undefined && !next.token.pastVerb && !next.token.text.endsWith("ing") && !/ly$/.test(next.token.text) && !sentence.words.some((word) => matches(word.token, next.token))
}

const VERB_FORM = /(?:ed|ing)$/

/** What was led, managed or built must be the same thing: "Led a team to launch a bank app" is not "Led a bank". */
function wrongObject(sentence: Clause, own: Placed, list: readonly Support[]): boolean {
  if (!own.token.pastVerb || isPassive(sentence, own.at)) return false
  const object = contentBetween(sentence, own.at, phraseEnd(sentence, own.at + 1)).at(-1)
  if (!object) return false
  const verbs = list.filter((entry) => entry.word.token.pastVerb || VERB_FORM.test(entry.word.token.text) || entry.word.at === 0)
  return (
    verbs.length > 0 &&
    verbs.every(({ clause, word }) => {
      const phrase = contentBetween(clause, word.at, phraseEnd(clause, word.at + 1))
      const before = contentBetween(clause, -1, word.at)
      return ![...phrase, ...before].some((entry) => matches(object.token, entry.token) && !describesMore(entry, clause, sentence))
    })
  )
}

/** "As a nurse" or "I was a manager" claims a job. The fact must claim it the same way. */
function claimsRole(clause: Clause, ofSomeone: (word: WordToken) => boolean): boolean {
  return clause.words.some((word, index) => {
    if (!ROLE_NOUNS.has(word.token.text) || !ofSomeone(word.token)) return false
    let back = word.at - 1
    let described = 0
    while (back >= 0 && described <= 3) {
      const token = clause.tokens[back]
      if (isWord(token, "am", "was", "as", "is", "been", "became", "become")) return true
      if (token.type !== "word" || (token.glue && !DETERMINERS.has(token.text))) return token.type === "name" || isBreak(token, ",")
      if (!token.glue) described += 1
      back -= 1
    }
    return back < 0 && index <= 3 && !clause.words.slice(0, index).some((entry) => entry.token.pastVerb)
  })
}

function wrongRole(sentence: Clause, facts: readonly FactClause[]): string | null {
  for (const word of sentence.words) {
    if (!ROLE_NOUNS.has(word.token.text)) continue
    const same = (other: WordToken) => other.text === word.token.text
    if (!facts.some((fact) => fact.words.some((entry) => same(entry.token)))) return word.token.text
    if (claimsRole(sentence, same) && !facts.some((fact) => claimsRole(fact, same))) return word.token.text
  }
  return null
}

/** "The most tickets" needs that very phrase: a "most" elsewhere in the fact ranks something else. */
const RANKING = /^(?:most|best|worst|first|second|last|only|top|least|biggest|largest|.{3,}est)$/

/** In "a small app for a large museum", "large" belongs to the museum, so "large app" is wrong. */
function describesOther(left: Placed, right: Placed, clause: Clause): boolean {
  let at = left.at + 1
  let run = 0
  while (true) {
    const token = clause.tokens[at]
    if (at === right.at) return false
    if (isBreak(token, "-")) {
      at += 1
      continue
    }
    if (token?.type !== "word" || token.glue || token.pastVerb) return run > 0
    run += 1
    at += 1
  }
}

/** Two neighbouring words describe one thing, so the fact must also have them close together. */
function wronglyJoined(sentence: Clause, supports: ReadonlyMap<Placed, readonly Support[]>): string | null {
  for (let index = 1; index < sentence.words.length; index += 1) {
    const left = sentence.words[index - 1]
    const right = sentence.words[index]
    const gap = right.at - left.at
    if (gap > 2 || (gap === 2 && !isBreak(sentence.tokens[left.at + 1], "-"))) continue
    if (left.token.pastVerb || right.token.pastVerb || /ly$/.test(left.token.text) || /ly$/.test(right.token.text)) continue
    // "It supports French": a verb in the present does not describe the word after it.
    if (left.token.text.endsWith("s") && (left.at === 0 || isWord(sentence.tokens[left.at - 1], "it", "that", "which", "and"))) continue
    const a = supports.get(left)
    const b = supports.get(right)
    if (!a?.length || !b?.length) continue
    if (!a.some((x) => b.some((y) => x.clause === y.clause && Math.abs(x.word.at - y.word.at) <= 10 && (!RANKING.test(left.token.text) || (y.word.at > x.word.at && y.word.at - x.word.at <= 3)) && (x.word.token.pastVerb || x.word.at === 0 || !describesOther(x.word, y.word, x.clause))))) return right.token.text
  }
  return null
}

/** Jobs, without the ones that are a rank ("chief", "founder", "professor"). */
const LABEL_ROLES = new Set([...ROLE_NOUNS].filter((word) => !/^(?:c.o|chief|founder|cofounder|owner|head|vp|president|partner|expert|professor|author)$/.test(word)))
const JOB_CLAIM = ["at", "as", "was", "were", "been", "had", "has", "have", "from", "by"]

/**
 * The posting's title without the employer: "Staff Engineer at Acme" gives "Staff Engineer". The browser sends
 * the title, so it has to be made of plain words for a job. A company, a prize or a rank gives an empty label.
 */
export function plainJobTitle(title: string): string {
  const first = plainText(title).split(/\s+(?:at|@|for|with|in|-)\s+|[,|:(@]/i)[0].trim()
  const words = first.replace(/\s+(?:I{1,3}|IV|V)$/, "").toLowerCase().split(/[\s/-]+/)
  const known = words.length <= 6 && words.every((word) => TITLE_WORDS.has(word) || LABEL_ROLES.has(word))
  return known && LABEL_ROLES.has(words.at(-1) ?? "") ? first : ""
}

function checkNamePlaces(clause: Clause, kinds: readonly string[]): Problem | null {
  for (let at = 0; at < clause.tokens.length; at += 1) {
    const token = clause.tokens[at]
    if (token.type !== "name") continue
    const kind = kinds[token.index]
    const previous = clause.tokens[at - 1]
    if (isWord(previous, "at") && kind !== "company") return problem("changed_meaning", "at")
    if (kind === "jobTitle") {
      const claim = clause.tokens.find((entry) => isWord(entry, ...JOB_CLAIM))
      if (claim) return problem("changed_meaning", claim.text)
    }
  }
  return null
}

/**
 * Decides in code whether the facts can carry the text. Null means no problem was found, which is needed
 * but not enough: the AI check still has to agree.
 *
 * The rule is "every word, number and symbol needs a source". The rest looks for true words put
 * together into something false: turned around, un-negated, un-limited, or done by someone else.
 */
export function findProblem(text: string, facts: readonly SupportFact[], names: AllowedNames = {}): Problem | null {
  if (hasHiddenCharacters(text)) return problem("unsupported", "hidden characters")

  const jobTitle = names.jobTitle ? plainJobTitle(names.jobTitle) : ""
  const known: [string, string][] = [
    ...(names.person ? ([[names.person, "person"], [names.person.split(" ")[0], "person"]] as [string, string][]) : []),
    ...(names.projects ?? []).map((name): [string, string] => [name, "project"]),
    ...(names.role ? ([[names.role.title, "title"], [names.role.company, "company"]] as [string, string][]) : []),
    ...(jobTitle ? ([[jobTitle, "jobTitle"]] as [string, string][]) : []),
  ]
  const factClauses: FactClause[] = facts.flatMap((fact) => splitClauses(tokenize(fact.text)).map((tokens) => ({ ...read(tokens), fact })))
  const factSymbols = new Set(facts.flatMap((fact) => tokenize(fact.text)).flatMap((token) => (token.type === "symbol" ? [token.text] : [])))
  // "10²" and "½" would otherwise read as other numbers.
  const oddNumber = text.match(/\p{No}/u)?.[0]
  if (oddNumber && !facts.some((fact) => fact.text.includes(oddNumber))) return problem("number_mismatch", oddNumber)
  if (text.includes("?") && !facts.some((fact) => fact.text.includes("?"))) return problem("changed_meaning", "?")

  const kindWords = new Set(facts.flatMap((fact) => (fact.kind ? (KIND_WORDS[fact.kind] ?? []) : [])))
  let claims = 0

  for (const tokens of splitClauses(tokenize(markNames(text, known.map(([name]) => name))))) {
    const sentence = read(tokens)
    const symbol = tokens.find((token) => token.type === "symbol" && !factSymbols.has(token.text))
    if (symbol) return problem("unsupported", symbol.text)
    claims += sentence.numbers.length + tokens.filter((token) => token.type === "name" && known[token.index]?.[1] !== "person").length

    const badName = checkNamePlaces(sentence, known.map(([, kind]) => kind))
    if (badName) return badName

    // A wrong number is the clearest reason to give, unless the sentence also claims a rank no fact mentions ("led").
    const badNumber = checkNumbers(sentence, factClauses)
    const supports = new Map<Placed, readonly Support[]>()
    for (const own of sentence.words) {
      const { list, meaning } = supportFor(own, sentence, factClauses)
      if (list.length > 0) {
        claims += 1
        supports.set(own, list)
        if (wrongDoer(sentence, own, list) || wrongObject(sentence, own, list)) return badNumber ?? problem("changed_meaning", own.token.text)
        continue
      }
      if (own.side === "plain" && kindWords.has(own.token.text)) continue
      if (["no", "without"].includes(own.token.text) && factClauses.some((clause) => clause.numbers.some((entry) => entry.number.value === 0))) continue
      if (saysUsing(own, sentence, factClauses)) continue
      if (own.token.text === "team" && factClauses.some(isShared)) continue
      const buildsOwn = own.token.keys.has(BUILD_KEY) && own.side === "plain" && factClauses.some((clause) => clause.fact.ownProject && isDescription(clause))
      if (buildsOwn && !meaning) continue
      const claimsRank = !meaning && Object.hasOwn(STRONG_VERBS, own.token.text)
      if (badNumber && !claimsRank) return badNumber
      return problem(meaning ? "changed_meaning" : "unsupported", own.token.text)
    }
    if (badNumber) return badNumber

    const role = wrongRole(sentence, factClauses)
    if (role) return problem("changed_meaning", role)
    const joined = wronglyJoined(sentence, supports)
    if (joined) return problem("changed_meaning", joined)

    // A limiter counts when this sentence leans on that clause for something no other clause says.
    const ownLimiters = new Set(limitersIn(sentence))
    const used = new Set<FactClause>()
    for (const list of supports.values()) {
      const clauses = new Set(list.map((entry) => entry.clause))
      const free = [...clauses].some((clause) => limitersIn(clause).every((group) => ownLimiters.has(group)) && !isShared(clause))
      if (!free) for (const clause of clauses) used.add(clause)
    }
    for (const clause of used) {
      if (limitersIn(clause).some((group) => !ownLimiters.has(group))) return problem("changed_meaning", limitersWord(clause, ownLimiters))
      if (isShared(clause) && !mentionsOthers(sentence)) return problem("changed_meaning", "team")
    }
  }

  if (claims === 0) return problem("unsupported")
  // The checks above name what is wrong. This one decides: what does not line up with a fact is refused.
  const kinds = known.map(([, kind]) => kind)
  return tellsTheFacts(text, markNames(text, known.map(([name]) => name)), kinds, facts) ? null : problem("changed_meaning")
}

function limitersWord(clause: Clause, kept: ReadonlySet<number>): string | undefined {
  return clause.words.find((word) => LIMITER_SETS.some((group, index) => !kept.has(index) && group.has(word.token.text)))?.token.text
}
