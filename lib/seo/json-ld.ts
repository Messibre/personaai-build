import type { Question } from "./faq"
import { absoluteUrl } from "./site"

const ESCAPES: Record<string, string> = { "<": "\\u003c", ">": "\\u003e", "&": "\\u0026", "\u2028": "\\u2028", "\u2029": "\\u2029" }

/** JSON for a <script> block. Nothing in the data can close the tag or start a new one. */
export function jsonLdText(data: object): string {
  return JSON.stringify(data).replace(/[<>&\u2028\u2029]/g, (character) => ESCAPES[character])
}

export function webApplicationData(description: string) {
  return {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: "PersonaAI",
    url: absoluteUrl("/"),
    description,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Any",
    browserRequirements: "Needs a web browser with JavaScript",
    inLanguage: "en",
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  }
}

export function faqData(questions: readonly Question[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: questions.map(({ question, answer }) => ({
      "@type": "Question",
      name: question,
      acceptedAnswer: { "@type": "Answer", text: answer.join(" ") },
    })),
  }
}
