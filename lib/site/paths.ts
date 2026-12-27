/** The only pages search engines and analytics may see. Everything else is private, including pages added later. */
export const PUBLIC_PATHS = ["/", "/job-match", "/privacy", "/help"] as const

export function isPublicPath(pathname: string): boolean {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname
  return (PUBLIC_PATHS as readonly string[]).includes(path)
}

/** What analytics may keep about a visit: the public page, with nothing after it. Null means do not send. */
export function publicUrlOnly(url: string): string | null {
  if (!URL.canParse(url)) return null
  const parsed = new URL(url)
  return isPublicPath(parsed.pathname) ? parsed.origin + parsed.pathname : null
}
