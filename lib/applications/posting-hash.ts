import { sha256 } from "@/lib/kv"

/** The same posting pasted twice gets the same hash, even when spaces or capitals differ. */
export function postingHash(text: string): string {
  return sha256(text.replace(/\s+/g, " ").trim().toLowerCase())
}
