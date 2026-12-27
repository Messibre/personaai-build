/**
 * The reviewed word lists behind the code check.
 *
 * Every entry makes the check more lenient or more strict, so add one only when both words really
 * mean the same thing in a resume. "improved" is not here next to "reduced", for example.
 */

/** Words that carry no claim of their own. No quantity, negation, time order, praise or ownership word belongs here. */
export const GLUE = new Set(
  (
    "a an the and or of in on at to for from by with as into onto within across through via per " +
    "is are was were be been being am has have had having do does did done can " +
    "i me my mine we us our ours you your he him his she her it its they them their this that these those " +
    "which who whom whose what where when while how so but yet also then there here even such both " +
    "called named including include includes using project projects"
  ).split(" "),
)

/** Always checked, even where they look like glue: they change who, when, how many or whether. */
export const NEGATORS = new Set(
  "not no never without none nobody nothing neither nor lack lacks lacking lacked zero insteadof except nolonger nofree".split(" "),
)

/** Which words of the facts carry a negation of the text. "never" is stronger than "not", so only itself supports it. */
export const NEGATION_SUPPORT: Record<string, readonly string[]> = {
  ...Object.fromEntries(["not", "no", "without", "nor", "neither"].map((word) => [word, ["not", "no", "never", "without", "nor", "neither", "none", "lacks"]])),
  never: ["never"],
  nofree: ["nofree", "no", "without", "not", "never"],
  insteadof: ["insteadof", "over", "not"],
  over: ["over", "insteadof"],
}

/** Verbs whose object is gone, stopped or refused. Their object must stay on that side. */
export const REMOVING_VERBS = new Set(
  (
    "remove removes removed removing delete deletes deleted deleting drop drops dropped dropping eliminate eliminates eliminated eliminating " +
    "avoid avoids avoided avoiding prevent prevents prevented preventing stop stops stopped stopping block blocks blocked blocking " +
    "replace replaces replaced replacing fail fails failed failing refuse refused decline declined reject rejects rejected rejecting " +
    "cancel cancelled canceled deprecate deprecated quit skip skips skipped skipping retire retired"
  ).split(" "),
)

export const CHANGE_VERBS = new Set(
  "move moved moves moving migrate migrated migrates migrating migration switch switched switches switching port ported porting convert converted converting rewrite rewrote rewritten rewriting translate translated upgrade upgraded transition transitioned change changed".split(" "),
)
export const CHOICE_VERBS = new Set("choose chose chosen choosing pick picked picking select selected selecting prefer preferred favor favored opt opted".split(" "))

/**
 * Words that make a fact smaller than it looks. A sentence that uses such a fact must keep a word
 * from the same group: "Helped build X" may not become "Built X".
 */
export const LIMITERS: readonly (readonly string[])[] = [
  "help helped helps helping assist assisted assists assisting aid aided contribute contributed contributes contributing contribution contributions participate participated participating involved collaborate collaborated collaborating collaboration collaborator pairing paired co".split(" "),
  "try tried tries trying attempt attempted attempting plan plans planned planning want wanted hope hoped hoping aim aims aimed goal goals intend intended propose proposed proposal consider considered considering explore explored exploring would could may might should will unfinished incomplete abandoned finalist nominated nomination shortlisted applied candidate".split(" "),
  "prototype prototypes prototyped prototyping demo demos mock mocked mockup mockups draft drafted simulated simulation concept toy beta experimental experiment sandbox staging locally tutorial coursework hypothetical fictional sample".split(" "),
  "partly partially partial some sometimes occasionally usually often mostly mainly largely nearly almost barely hardly rarely".split(" "),
  "learn learned learning learnt study studied studying beginner basic basics novice".split(" "),
  "myself yourself himself herself themselves self".split(" "),
  "only just merely solely".split(" "),
  "alleged allegedly reportedly expected estimated estimate estimates projected potential potentially".split(" "),
]

/** Directly in front of a noun these shrink it: "vice president" may not become "president". */
export const SHRINKING_PREFIXES = new Set(
  "vice assistant deputy associate junior trainee apprentice acting interim student former ex sub semi quasi pseudo near honorary adjunct intern aspiring".split(" "),
)

export const PEOPLE_WITH = new Set(
  "team teams colleague colleagues classmate classmates teammate teammates partner partners friend friends cofounder coworker coworkers peers".split(" "),
)

export const ROLE_NOUNS = new Set(
  (
    "engineer developer designer manager director scientist analyst architect lead leader consultant researcher administrator specialist " +
    "writer editor teacher nurse doctor professor founder cofounder owner head chief ceo cto cfo coo vp president officer programmer " +
    "coach mentor supervisor coordinator maintainer author producer strategist technician tutor instructor accountant lawyer artist " +
    "photographer journalist operator planner recruiter marketer assistant associate intern principal partner chef therapist pharmacist " +
    "librarian translator surgeon physician biologist chemist physicist economist expert"
  ).split(" "),
)

/** Strong verbs need the same verb in the fact. "management" and "sales leads" do not make "managed" and "led" true. */
export const STRONG_VERBS: Record<string, readonly string[]> = {
  led: ["led", "leading"],
  managed: ["managed", "managing", "manages", "manage"],
  owned: ["owned", "owning"],
  architected: ["architected", "architecting"],
  directed: ["directed", "directing"],
  headed: ["headed", "heading"],
  founded: ["founded", "founding"],
  mentored: ["mentored", "mentoring", "mentor"],
  supervised: ["supervised", "supervising"],
  awarded: ["awarded"],
  authored: ["authored", "wrote", "written", "writing"],
}

/** Something went wrong, was taken back or was not real. A sentence that uses such a fact must say so. */
export const UNDOING = new Set(
  (
    "failed fail fails failing failure unsuccessful unsuccessfully cancelled canceled cancellation refused forgot rejected declined denied withdrew withdrawn " +
    "reverted scrapped shelved discontinued recalled postponed delayed crashed broke broken lost missed dropped invalid wrong incorrect false " +
    "fake stolen copied plagiarized hoped supposed intended meant asked told wanted offered invited promised agreed threatened pretended dreamed " +
    "allegedly mistaken mistakenly accidentally test trial practice practise benchmark theory synthetic dummy pilot pretend unable impossible illegal unlicensed expired"
  ).split(" "),
)

/** "Awarded a grant" in a bullet is what happened to the person. It could be either, so it is never told as "I awarded". */
export const PASSIVE_STARTS = new Set("awarded given offered granted named elected appointed told honored honoured".split(" "))
/** The same for "Asked to manage" and "Selected for a talk", but "Asked 40 patients" is what the person did. */
export const PASSIVE_BEFORE_LINK = new Set(
  "asked invited hired nominated promoted selected chosen shortlisted featured accepted admitted certified licensed recognized recognised trained supervised mentored sponsored funded fired paid".split(" "),
)

/** Plain words for a job. A title from a posting may stand in the tagline only when it is made of nothing else. */
export const TITLE_WORDS = new Set(
  (
    "junior senior staff lead principal graduate trainee intern entry level mid of and " +
    "software frontend backend fullstack front end back full stack web mobile ios android cloud data machine learning ml ai platform infrastructure " +
    "devops site reliability security network systems system embedded hardware firmware game graphics ui ux user interface experience product design " +
    "visual interaction brand graphic motion content technical support customer success sales marketing growth finance financial business operations " +
    "project program programme research quality assurance qa test automation database solutions sound video film music office legal clinical medical " +
    "mechanical electrical civil chemical structural environmental industrial process manufacturing primary secondary school english science math maths " +
    "tools tooling visualization visualisation analytics accessibility community social media event events travel"
  ).split(" "),
)

/** Two words support each other when they share a group. */
const SYNONYMS: readonly string[] = [
  "build create make develop implement write code program construct",
  "reduce cut lower decrease shrink trim reduction fall",
  "increase raise grow growth rise",
  "improve enhance improvement",
  "use utilize employ",
  "support handle",
  "help assist aid contribute contribution",
  "mentor coach mentorship",
  "teach instruct",
  "fix repair resolve",
  "move migrate switch port transition",
  "begin start",
  "release launch ship",
  "publish release",
  "add introduce",
  "contain comprise",
  "remove delete eliminate",
  "choose pick select choice selection",
  "decide decision",
  "verify validate",
  "author write",
  "application app",
  "website site",
  "repository repo",
  "documentation docs",
  "configuration config",
  "database db",
  "authentication auth",
  "accessible accessibility a11y",
  "reliable reliability",
  "scalable scalability",
  "secure security",
  "performant performance",
  "available availability",
  "consistent consistency consistently",
  "visualize visualization",
  "automate automatic automation automatically",
  "integrate integration",
  "customer client",
  "enable allow let",
  "uniform consistent",
  "require need",
  "adopt use",
  "several multiple",
  "quick fast",
  "large big",
  "display show visualize",
  "bug defect",
  "all every each",
  "detect spot",
  "answer reply respond",
  "setup configure",
  "video footage",
  "organize arrange",
  "standard standardize standardized standardization",
  "diagram diagramming",
  "optimize optimization",
  "analyze analysis analytics",
  "schedule scheduler",
  "people person",
  "rural countryside",
  "photo photograph picture",
  "weekly week",
  "monthly month",
  "daily day",
  "yearly annual annually year",
  "javascript js",
  "typescript ts",
  "react reactjs",
  "vue vuejs",
  "nodejs node",
  "postgresql postgres psql",
  "mongodb mongo",
  "kubernetes k8s",
  "golang go",
  "sass scss",
  "html html5",
  "css css3",
  "python py",
]

/** A sentence may use the wider word on the left when the fact has one of the narrower words. Never the other way round. */
const WIDER: Record<string, string> = {
  tool: "cli library compiler script app application engine plugin extension utility bot linter generator tracker scheduler",
  software: "app application compiler library cli",
  library: "package",
}

/** Written forms that mean exactly the same. Applied to facts and sentences alike, before splitting into words. */
export const SAME_FORM: readonly (readonly [RegExp, string])[] = [
  [/\bc\+\+/g, "cplusplus"],
  [/\bc#/g, "csharp"],
  [/\bf#/g, "fsharp"],
  [/(?<![\p{L}\p{N}])\.net\b/gu, "dotnet"],
  [/\b(next|node|vue|react|three|nuxt|express|d3)\.?js\b/g, "$1js"],
  [/\bcan't\b/g, "can not"],
  [/\bcannot\b/g, "can not"],
  [/\bwon't\b/g, "will not"],
  [/n't\b/g, " not"],
  [/\bnot (?:only|just|merely)\b/g, " "],
  [/'m\b/g, " am"],
  [/'re\b/g, " are"],
  [/'ve\b/g, " have"],
  [/'d\b/g, " would"],
  [/'ll\b/g, " will"],
  [/&/g, " and "],
  [/\bno longer\b/g, "nolonger"],
  [/\b(?:instead of|rather than|as opposed to)\b/g, "insteadof"],
  [/\bfree (?:of|from)\b/g, "without"],
  [/(?<=\p{L})-free\b/gu, " nofree"],
  // "does not crash" is a habit, so "never crashes" says the same. "Did not crash" is one event and does not.
  [/\bdo(?:es)? not\b/g, "never"],
  [/\bdown from\b/g, "reduced from"],
  [/\bup from\b/g, "increased from"],
  [/\bas well as\b/g, "and"],
  [/\b(?:minus|negative) (?=\d)/g, "-"],
  [/\bworking (in|with|on)\b/g, "$1"],
  [/\bin order to\b/g, "to"],
  [/\bframes (?:per|a) second\b/g, "fps"],
  [/\banalys(e|ed|es|er|ing)\b/g, "analyz$1"],
  [/\b(?:single|just one)\b/g, "one"],
  [/\bper ?cent\b/g, "%"],
  [/\b(?:each|every) (day|week|month|year|night|hour|minute|second)\b/g, "a $1"],
  [/\b(?:a|one)[ -]third\b(?! (?:party|parties|person))/g, "33.33 %"],
  [/\btwo[ -]thirds\b/g, "66.67 %"],
  [/\b(?:a|one)[ -]quarter\b/g, "25 %"],
  [/\bthree[ -]quarters\b/g, "75 %"],
  [/\buser interfaces?\b/g, "ui"],
  [/\buser experience\b/g, "ux"],
  [/\bmachine learning\b/g, "ml"],
  [/\bnatural language processing\b/g, "nlp"],
  [/\blarge language models?\b/g, "llm"],
  [/\bllms\b/g, "llm"],
  [/\bcontinuous integration\b/g, "ci"],
  [/\bamazon web services\b/g, "aws"],
  [/\bgoogle cloud(?: platform)?\b/g, "gcp"],
  [/\bopen[- ]source(?:d)?\b/g, "opensource"],
  [/\breal[- ]time\b/g, "realtime"],
  [/\bfront[- ]end\b/g, "frontend"],
  [/\bback[- ]end\b/g, "backend"],
  [/\bfull[- ]stack\b/g, "fullstack"],
  [/\be-commerce\b/g, "ecommerce"],
  [/\bweb ?sites?\b/g, "website"],
  [/\bdata ?bases?\b/g, "database"],
  [/\bset(?:ting)? up\b/g, "setup"],
  [/\bco[- ](founder|founded|author|authored|led|wrote|created|built|developed|designed)\b/g, "co $1"],
]

const IRREGULAR: Record<string, string> = Object.fromEntries(
  (
    "used:use built:build made:make led:lead wrote:write written:write ran:run grew:grow grown:grow kept:keep held:hold taught:teach won:win " +
    "winning:win sold:sell brought:bring began:begin begun:begin chose:choose chosen:choose sent:send spent:spend gave:give given:give " +
    "took:take taken:take became:become got:get went:go saw:see seen:see drew:draw drawn:draw drove:drive driven:drive rose:rise " +
    "risen:rise fell:fall fallen:fall lost:lose paid:pay met:meet bought:buy caught:catch spoke:speak spoken:speak broke:break " +
    "broken:break shown:show sought:seek rewrote:rewrite rewritten:rewrite rebuilt:rebuild people:person children:child men:man women:woman " +
    "indices:index criteria:criterion"
  )
    .split(" ")
    .map((pair) => pair.split(":") as [string, string]),
)

/** Endings that look like grammar but are part of the word, or that would join words with different meanings. */
export const WHOLE = new Set(
  (
    "engineering engineered during string bring thing nothing something spring king ring sing evening morning news process access business " +
    "across address analysis series species daily hardly nearly barely early only family reply apply supply assembly monthly weekly yearly " +
    "production organization united need feed speed seed embed hundred red shared bed wireless less unless status bus virus campus focus always " +
    "perhaps canvas atlas christmas lens gas plus us as is was has this his its axis basis redis kubernetes aws css js ios ts dns https tls " +
    "station mention nation version session function section question million billion trillion"
  ).split(" "),
)

function dropFinal(word: string): string {
  let out = word
  if (out.length > 3 && /([b-df-hj-np-tv-z])\1$/.test(out)) out = out.slice(0, -1)
  if (out.length > 3 && out.endsWith("e")) out = out.slice(0, -1)
  if (out.length > 3 && out.endsWith("i")) out = `${out.slice(0, -1)}y`
  return out
}

/** The word without its grammar ending. More than one form when English allows two: "migration" gives migrat and migr. */
export function stems(input: string): Set<string> {
  const word = IRREGULAR[input] ?? input
  if (WHOLE.has(word) || word.length < 4 || /\d/.test(word)) return new Set([word.length > 3 && !WHOLE.has(word) ? word.replace(/s$/, "") : word])
  let base = word
  if (base.length > 6) base = base.replace(/(al|im|or|an|ar|er|at|il|on|in)is(e|ed|es|er|ing|ation|ations)$/, "$1iz$2")
  if (base.length > 5) base = base.replace(/our(s|ed|ing|al)?$/, "or$1")
  if (/ies$/.test(base) && base.length > 4) base = base.replace(/ies$/, "y")
  else if (/(ch|sh|ss|x|z)es$/.test(base)) base = base.slice(0, -2)
  else if (/[^sui]s$/.test(base)) base = base.slice(0, -1)
  if (WHOLE.has(base)) return new Set([base])

  const out = new Set<string>()
  if (/ied$/.test(base)) out.add(base.replace(/ied$/, "y"))
  else if (/[^e]ed$/.test(base) && base.length > 4) out.add(dropFinal(base.slice(0, -2)))
  else if (/ing$/.test(base) && base.length > 5) out.add(dropFinal(base.slice(0, -3)))
  else if (/ation$/.test(base) && base.length > 7) {
    out.add(dropFinal(base.slice(0, -5)))
    out.add(base.slice(0, -3))
  } else if (/[st]ion$/.test(base) && base.length > 6) out.add(base.slice(0, -3))
  else if (/ment$/.test(base) && base.length > 7) out.add(dropFinal(base.slice(0, -4)))
  else if (/ically$/.test(base)) out.add(base.slice(0, -4))
  else if (/ly$/.test(base) && base.length > 5) out.add(dropFinal(base.slice(0, -2)))
  else out.add(dropFinal(base))
  return out
}

const GROUPS = new Map<string, Set<number>>()
SYNONYMS.forEach((line, index) => {
  for (const word of line.split(" ")) {
    for (const stem of stems(word)) GROUPS.set(stem, (GROUPS.get(stem) ?? new Set<number>()).add(index))
  }
})

/** Stems plus synonym groups. Two words match when their keys overlap. */
export function keysOf(word: string): Set<string> {
  const own = stems(word)
  const out = new Set<string>()
  for (const stem of own) {
    out.add(stem)
    for (const group of GROUPS.get(stem) ?? []) out.add(`#${group}`)
  }
  return out
}

const NARROWER = new Map(
  Object.entries(WIDER).map(([word, list]) => [[...stems(word)][0], new Set(list.split(" ").flatMap((item) => [...stems(item)]))]),
)

export function narrowerOf(word: string): ReadonlySet<string> | undefined {
  return NARROWER.get([...stems(word)][0])
}

export const BUILD_KEY = [...keysOf("build")].find((key) => key.startsWith("#")) ?? "build"

/** The question the user answered is part of the answer: "What was the hardest part?" */
export const KIND_WORDS: Partial<Record<string, readonly string[]>> = {
  hard: ["found", "hardest", "hard", "part", "challenge", "difficult"],
  decided: ["decided", "decision", "chose", "choice"],
  outcome: ["result", "outcome"],
}

const PAST_VERB = /[^e]ed$/
const IRREGULAR_PAST = new Set(
  "built made led wrote ran grew kept held taught won sold brought began chose sent spent gave took became drew drove rose cut set lost paid met bought caught spoke broke rewrote rebuilt fell went came saw got left flew read".split(" "),
)
const NOT_VERBS = new Set("need speed embed shared united hundred red based related advanced distributed automated detailed".split(" "))

/** A past-tense verb. In a bullet or after "I" it is a claim about what the person did. */
export function isPastVerb(word: string): boolean {
  return !NOT_VERBS.has(word) && (IRREGULAR_PAST.has(word) || (word.length > 3 && PAST_VERB.test(word)))
}
