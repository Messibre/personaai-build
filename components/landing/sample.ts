import type { Removed, SentenceState } from "@/lib/schemas/tailor"

/*
 * The sample on the landing page. Alex Chen is an invented person from fixtures/.
 * tests/seo/sample.test.ts runs every sentence through the real check, so the page cannot show
 * a "supported" sentence that the product itself would take out.
 */

export interface SampleFact {
  text: string
  /** Where Alex got it from. */
  source: string
}

export const FACTS = {
  "fact_dos-metric": { text: "Built a canvas editor handling 50k+ vector nodes at 60 FPS", source: "Resume, DesignOS" },
  "fact_dos-mentor": { text: "Mentored 8 senior engineers", source: "Resume, DesignOS" },
  "fact_lf-outcome": { text: "Reduced Time to Interactive from 4.2s to 1.1s", source: "Resume, LoomFlow Technologies" },
  "fact_lf-metric": { text: "Improved Largest Contentful Paint by 65%", source: "Resume, LoomFlow Technologies" },
  "fact_cf-built": { text: "GPU-accelerated infinite canvas and diagramming engine built with WebGL and React", source: "GitHub, canvas-flow" },
  "fact_cf-decided": {
    text: "Moved from SVG DOM rendering to a dual-layer canvas: an offscreen WebGL scene plus an invisible accessibility tree",
    source: "Project notes, canvas-flow",
  },
  "fact_htg-metric": { text: "Supports 100k+ rows", source: "GitHub, headless-tree-grid" },
  "fact_apex-tech": { text: "Integrated GraphQL endpoints with Apollo Client", source: "Resume, Apex Interactive" },
} as const satisfies Record<string, SampleFact>

export type SampleFactId = keyof typeof FACTS

export interface SampleSentence {
  text: string
  factId: SampleFactId
  state: Exclude<SentenceState, "not_checked">
}

export interface SampleRemoved {
  text: string
  factId: SampleFactId
  reason: Removed["reason"]
  why: string
}

/** Lines from fixtures/jobs/frontend-engineer.txt, word for word. */
export const POSTING = {
  title: "Frontend Engineer, Web Platform",
  hero: "Hands-on web performance work: profiling, bundle size and rendering cost.",
  matched: "Improve web performance on slow networks and older laptops.",
  missing: "Writing unit tests with Jest or Vitest.",
} as const

export const HERO = {
  sentence: { text: "I built a canvas editor that handles 50k+ vector nodes at 60 FPS.", factId: "fact_dos-metric", state: "ai" },
  removed: { text: "I led a team of twelve engineers.", factId: "fact_dos-mentor", reason: "unsupported", why: "No fact says this." },
} as const satisfies { sentence: SampleSentence; removed: SampleRemoved }

/** Shorter, because a preview image in a chat is small. */
export const SHARED = {
  sentence: { text: "I mentored eight senior engineers.", factId: "fact_dos-mentor", state: "ai" },
  removed: { text: "I led a team of twelve.", factId: "fact_dos-mentor", reason: "unsupported", why: "No fact says this." },
} as const satisfies { sentence: SampleSentence; removed: SampleRemoved }

export const FOLLOWED = {
  before: "Spearheaded the core workflow editor redesign, ",
  found: "reducing Time to Interactive (TTI) from 4.2s to 1.1s",
  after: " and improving Largest Contentful Paint (LCP) by 65%.",
  sentence: { text: "I reduced Time to Interactive from 4.2s to 1.1s.", factId: "fact_lf-outcome", state: "ai" },
} as const satisfies { before: string; found: string; after: string; sentence: SampleSentence }

export const RESULT = {
  page: [
    {
      projectId: "proj_canvas-flow",
      name: "canvas-flow",
      sentences: [
        { text: "An infinite canvas and diagramming engine, GPU-accelerated and built with WebGL and React.", factId: "fact_cf-built", state: "ai" },
        { text: "I moved from SVG DOM rendering to a dual-layer canvas: an offscreen WebGL scene plus an invisible accessibility tree.", factId: "fact_cf-decided", state: "ai" },
      ],
    },
    {
      projectId: "proj_headless-tree-grid",
      name: "headless-tree-grid",
      sentences: [{ text: "Supports 100k+ rows", factId: "fact_htg-metric", state: "exact" }],
    },
  ],
  resume: [
    {
      job: "Staff Frontend Engineer, DesignOS",
      sentences: [
        { text: "Built a canvas editor handling 50k+ vector nodes at 60 FPS", factId: "fact_dos-metric", state: "exact" },
        { text: "Mentored 8 senior engineers", factId: "fact_dos-mentor", state: "exact" },
      ],
    },
    {
      job: "Senior Frontend Engineer, LoomFlow Technologies",
      sentences: [{ text: "Reduced Time to Interactive from 4.2s to 1.1s", factId: "fact_lf-outcome", state: "exact" }],
    },
    {
      job: "Frontend Software Engineer, Apex Interactive",
      sentences: [{ text: "Integrated GraphQL endpoints with Apollo Client", factId: "fact_apex-tech", state: "exact" }],
    },
  ],
  note: [
    { text: "I built a canvas editor that handles 50k+ vector nodes at 60 FPS.", factId: "fact_dos-metric", state: "ai" },
    { text: "At LoomFlow Technologies I reduced Time to Interactive from 4.2s to 1.1s.", factId: "fact_lf-outcome", state: "ai" },
  ],
  removed: [
    { text: "I led a team of twelve engineers.", factId: "fact_dos-mentor", reason: "unsupported", why: "No fact says this." },
    { text: "Improved Largest Contentful Paint by 65%.", factId: "fact_lf-metric", reason: "unconfirmed_fact", why: "Alex has not confirmed this fact." },
  ],
  gaps: ["Testing", "Tailwind CSS", "Responsive Design"],
} as const satisfies {
  page: readonly { projectId: string; name: string; sentences: readonly SampleSentence[] }[]
  resume: readonly { job: string; sentences: readonly SampleSentence[] }[]
  note: readonly SampleSentence[]
  removed: readonly SampleRemoved[]
  gaps: readonly string[]
}
