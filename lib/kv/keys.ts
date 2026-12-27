import { createHash } from "node:crypto"

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex")
}

/** Every key this app writes. Secrets are only ever stored as a hash. */
export const keys = {
  vault: (vaultId: string) => `v2:vault:${vaultId}`,
  vaultIndex: "v2:vaults",
  /** Says for one hour that this vault was deleted. */
  deletedVault: (vaultIdHash: string) => `v2:deleted:${vaultIdHash}`,
  /** Private link: hash of the secret -> vault id. */
  link: (secretHash: string) => `v2:link:${secretHash}`,
  session: (tokenHash: string) => `v2:session:${tokenHash}`,
  /** Hashes of the cookies opened for one vault, so they can be deleted with it. */
  sessions: (vaultId: string) => `v2:sessions:${vaultId}`,
  application: (vaultId: string, id: string) => `v2:app:${vaultId}:${id}`,
  applications: (vaultId: string) => `v2:apps:${vaultId}`,
  /** One long task, so a retry finds the first result instead of paying twice. */
  task: (vaultId: string, requestId: string) => `v2:task:${vaultId}:${requestId}`,
  page: (pageId: string) => `v2:page:${pageId}`,
  pages: (vaultId: string) => `v2:pages:${vaultId}`,
  allPages: "v2:pages-all",
  report: (id: string) => `v2:report:${id}`,
  reports: "v2:reports",
  fitReport: (id: string) => `v2:fit:${id}`,
  limit: (name: string, subject: string, window: string) => `v2:limit:${name}:${subject}:${window}`,
  flag: (name: string) => `v2:flag:${name}`,
  /** Written by versions before feat/hardening. The id in the key was the password. */
  legacyVault: (oldId: string) => `vault:${oldId}`,
  legacyIndex: "vaults:index",
} as const
