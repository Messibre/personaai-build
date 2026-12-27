export type VaultStoreErrorCode = "invalid_id" | "invalid_vault" | "corrupt" | "io" | "config"

// lead: delete this file after merging hardening/publishing. Only the old lib/publish/records.ts still uses it.
export class VaultStoreError extends Error {
  constructor(
    readonly code: VaultStoreErrorCode,
    message: string,
  ) {
    super(message)
    this.name = "VaultStoreError"
  }
}
