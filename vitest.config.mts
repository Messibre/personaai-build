import { defineConfig } from "vitest/config"
import path from "node:path"

export default defineConfig({
  // Tests name their client address in this header. Production never trusts it: see lib/security/client-address.ts.
  test: { env: { TRUSTED_IP_HEADER: "x-forwarded-for" } },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./"),
    },
  },
})
