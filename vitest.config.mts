import { configDefaults, defineConfig } from "vitest/config"
import path from "node:path"

export default defineConfig({
  // Tests name their client address in this header. Production never trusts it: see lib/security/client-address.ts.
  test: {
    env: { TRUSTED_IP_HEADER: "x-forwarded-for" },
    // Those run in a real browser: pnpm test:browser.
    exclude: [...configDefaults.exclude, "tests/browser/**"],
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./"),
    },
  },
})
