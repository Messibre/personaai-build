import { applicationRecordSchema, type ApplicationRecord } from "@/lib/schemas/application"
import { pageRecordSchema, type PageRecord, type PageStatus } from "@/lib/schemas/page"

const AT = "2026-03-02T10:00:00.000Z"
const HASH = "b".repeat(64)

export function applicationRow(vaultId: string, change: Partial<ApplicationRecord> = {}): ApplicationRecord {
  return applicationRecordSchema.parse({
    version: 1,
    id: crypto.randomUUID(),
    vaultId,
    createdAt: AT,
    updatedAt: AT,
    postingText: "We need a designer who can prototype.",
    postingHash: HASH,
    job: { title: "Product designer", requirements: [], topThree: [] },
    gaps: [],
    picks: [],
    selection: { experience: [], education: [], contacts: [], github: false },
    template: "minimal-clean",
    colorScheme: "ocean",
    draft: { tagline: "", about: [], projects: [], resumeBullets: [], note: [] },
    removed: [],
    check: { checkedAt: AT, expiresAt: AT, vaultVersion: 1, draftHash: HASH, facts: {}, states: {} },
    ...change,
  })
}

export function pageRow(vaultId: string, status: PageStatus): PageRecord {
  const id = crypto.randomUUID()
  return pageRecordSchema.parse({
    version: 1,
    id,
    vaultId,
    projectName: `personaai-${id.slice(0, 8)}-secretish`,
    host: `page-${id.slice(0, 8)}.example.app`,
    jobTitle: "Product designer",
    status,
    indexable: false,
    createdAt: AT,
    updatedAt: AT,
  })
}
