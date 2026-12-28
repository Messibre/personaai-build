import { vaultSchema, type Vault } from "@/lib/schemas/vault"
import { setName, VaultOpError, withBumpedTimestamp } from "@/lib/vault/ops"
import { nameNeedsConfirm } from "@/lib/vault/usable"

export interface Contact {
  name: string
  email: string
  /** One link on each line. */
  links: string
}

export const contactOf = (vault: Vault): Contact => ({
  name: nameNeedsConfirm(vault) ? "" : vault.person.name,
  email: vault.person.email ?? "",
  links: vault.person.links.join("\n"),
})

/** "example.com" becomes "https://example.com". */
function fullLink(line: string): string {
  return /^[a-z][a-z\d+.-]*:/i.test(line) ? line : `https://${line}`
}

export function saveContact(vault: Vault, { name, email, links }: Contact): Vault {
  const lines = [...new Set(links.split("\n").map((line) => line.trim()).filter(Boolean).map(fullLink))]
  const { email: _old, ...rest } = vault.person
  const person = { ...rest, links: lines, ...(email.trim() ? { email: email.trim() } : {}) }
  const { shape } = vaultSchema.shape.person
  if (!shape.email.safeParse(person.email).success) throw new VaultOpError("This is not an email address. Check it, or leave it empty.")
  const bad = lines.find((line) => !shape.links.safeParse([line]).success)
  if (bad !== undefined) throw new VaultOpError(`This link does not work: ${bad}. A link looks like https://example.com.`)
  const next = { ...vault, person }
  return name.trim() ? setName(next, name) : withBumpedTimestamp(next)
}
