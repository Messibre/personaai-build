import { randomBytes } from "node:crypto"

/**
 * The internal id of a vault. It is not a password: the private link secret is.
 * It is random all the same, so that ids do not tell how many vaults there are.
 */
export function createVaultId(): string {
  return randomBytes(24).toString("base64url")
}
