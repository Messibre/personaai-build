type Env = Record<string, string | undefined>

/**
 * The public site: any Vercel deployment that runs a production build, previews included, because a preview
 * has a public address and real keys too. A local `next start` is not production.
 */
export function isProduction(env: Env = process.env): boolean {
  return env.VERCEL_ENV === "production" || (Boolean(env.VERCEL) && env.NODE_ENV === "production")
}

/** The old generator at /legacy and the routes only it uses. */
export function legacyEnabled(env: Env = process.env): boolean {
  return !isProduction(env) || env.ENABLE_LEGACY === "true"
}

/** In production, publishing needs its own switch and an access code. OPEN_ACCESS does not open it. Any value but "true" stops it everywhere. */
export function publishingAllowed(env: Env = process.env): boolean {
  if (env.PUBLISHING_ENABLED && env.PUBLISHING_ENABLED !== "true") return false
  return !isProduction(env) || (env.PUBLISHING_ENABLED === "true" && Boolean(env.BETA_ACCESS_CODE))
}
