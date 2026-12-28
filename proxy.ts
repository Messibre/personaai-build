import { NextResponse, type NextRequest } from "next/server"
import { VAULT_ID_PATTERN } from "@/lib/schemas/vault"
import { PUBLIC_PATHS } from "@/lib/site/paths"

/*
 * Runs before every page and API route.
 * 1. Moves a vault id out of an old address. Old links had it in `?id=`, where logs and other sites could see it.
 * 2. Gives every page a script policy with a new nonce, so injected scripts do not run.
 * 3. Keeps private pages and answers out of caches and search engines.
 * Never log the address here: it can hold an id.
 */

/** Pages without personal content. Every other page counts as private, so a new page is safe by default. */
const PUBLIC_PAGES = new Set<string>([...PUBLIC_PATHS, "/report"])

/** Where an old link goes after the vault is open. */
const OLD_LINKS: Record<string, string> = { "/vault": "/vault", "/tailor": "/jobs/new" }

export function proxy(request: NextRequest): NextResponse {
  const path = request.nextUrl.pathname.replace(/(.)\/+$/, "$1")
  if (path.startsWith("/api/")) {
    const answer = keepPrivate(NextResponse.next())
    // An answer is data. If a browser opens one as a page, nothing in it may load or run.
    answer.headers.set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
    return answer
  }

  const next = OLD_LINKS[path]
  if (next && request.nextUrl.searchParams.has("id")) {
    const id = request.nextUrl.searchParams.getAll("id").find((value) => VAULT_ID_PATTERN.test(value))
    // The part after # is not sent to any server.
    return redirect(request, `/open?next=${next}${id ? `#k=${id}` : ""}`)
  }
  if (path === "/tailor") return redirect(request, "/jobs/new")

  const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64")
  const policy = scriptPolicy(nonce)
  // Next.js reads the nonce from the policy on the request. The layout reads x-nonce.
  const headers = new Headers(request.headers)
  headers.set("x-nonce", nonce)
  headers.set("Content-Security-Policy", policy)
  const response = NextResponse.next({ request: { headers } })
  response.headers.set("Content-Security-Policy", policy)
  if (!PUBLIC_PAGES.has(path)) return keepPrivate(response)
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin")
  return response
}

function redirect(request: NextRequest, target: string): NextResponse {
  return keepPrivate(NextResponse.redirect(new URL(target, request.nextUrl.origin), 307))
}

function keepPrivate(response: NextResponse): NextResponse {
  response.headers.set("Cache-Control", "no-store")
  response.headers.set("X-Robots-Tag", "noindex, nofollow")
  response.headers.set("Referrer-Policy", "no-referrer")
  return response
}

/**
 * Previews are srcdoc frames and follow the same policy, so it also allows the fonts that the templates use.
 * Inline styles stay allowed: the templates and React need them, and a style cannot run code.
 */
function scriptPolicy(nonce: string): string {
  // React needs eval for its error pages while developing. A production build does not.
  const development = process.env.NODE_ENV === "development"
  return [
    "default-src 'self'",
    `script-src 'nonce-${nonce}' 'strict-dynamic'${development ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data: https://avatars.githubusercontent.com",
    `connect-src 'self'${development ? " ws:" : ""}`,
    "frame-src 'self' blob: about:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ")
}

export const config = {
  // Everything except built files and pictures.
  matcher: ["/((?!_next/static|_next/image|_vercel/|.*\\.(?:svg|png|jpg|jpeg|webp|ico|txt|xml)$).*)"],
}
