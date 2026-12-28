/**
 * Things only the owner of the site can state. We do not guess them.
 * Each one that is empty is shown on /privacy as "The owner of this site must add".
 */
export const LEGAL_FACTS = [
  { env: "OWNER_NAME", label: "Who runs this site", missing: "who runs this site and is responsible for your data" },
  { env: "OWNER_CONTACT", label: "Contact", missing: "an address for questions and requests about your data" },
  { env: "OWNER_LEGAL_BASIS", label: "Legal basis", missing: "the legal basis for keeping your data" },
  { env: "OWNER_SERVER_REGIONS", label: "Where the servers are", missing: "the country or region of the database and the servers" },
  { env: "OWNER_GEMINI_TERMS", label: "Google Gemini terms", missing: "which Google Gemini plan is used, and whether Google may keep or read what is sent" },
] as const

export interface LegalFact {
  env: string
  label: string
  missing: string
  value: string | null
}

export function legalFacts(env: Record<string, string | undefined> = process.env): LegalFact[] {
  return LEGAL_FACTS.map((fact) => ({ ...fact, value: env[fact.env]?.trim() || null }))
}
