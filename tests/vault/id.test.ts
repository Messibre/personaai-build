import { expect, it } from "vitest"
import { VAULT_ID_PATTERN } from "@/lib/schemas/vault"
import { createVaultId } from "@/lib/vault/id"

it("makes 1000 different 32 character ids that match the vault id pattern", () => {
  const ids = Array.from({ length: 1000 }, () => createVaultId())
  expect(new Set(ids).size).toBe(1000)
  expect(ids.every((id) => id.length === 32 && VAULT_ID_PATTERN.test(id))).toBe(true)
})
