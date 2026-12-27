type Env = Record<string, string | undefined>

const LOCAL = "http://localhost:3000"

function httpsOrigin(value: string | undefined): string | null {
  if (!value || !URL.canParse(value)) return null
  const url = new URL(value)
  return url.protocol === "https:" ? url.origin : null
}

/** The address the environment names, or null on a machine without one. */
export function publicOrigin(env: Env = process.env): string | null {
  const vercelHost = env.VERCEL_PROJECT_PRODUCTION_URL
  return httpsOrigin(env.NEXT_PUBLIC_SITE_URL) ?? httpsOrigin(vercelHost && `https://${vercelHost}`)
}

/** The public address of this site, with no slash at the end. */
export function siteUrl(env: Env = process.env): string {
  return publicOrigin(env) ?? LOCAL
}

export function absoluteUrl(path: string, env: Env = process.env): string {
  return path === "/" ? `${siteUrl(env)}/` : `${siteUrl(env)}${path}`
}

/** A preview shows unfinished work at a public address, so search engines must stay away from all of it. */
export function isPreview(env: Env = process.env): boolean {
  return env.VERCEL_ENV === "preview"
}
