import { createHash } from "node:crypto"
import { describe, expect, it } from "vitest"
import { deploymentConfig, guardHtml, MAX_HTML_BYTES, readBuildId } from "@/lib/publish/html-guard"

const page = (body: string, head = "") => `<!DOCTYPE html><html><head><title>Alex</title>${head}</head><body>${body}</body></html>`
const sha = (text: string) => `'sha256-${createHash("sha256").update(text).digest("base64")}'`
const headersOf = (html: string, indexable = false) => {
  const result = guardHtml(html, indexable)
  if (!result.ok) throw new Error(result.problem)
  return Object.fromEntries(result.headers.map((item) => [item.key, item.value]))
}

describe("what a public page may never contain", () => {
  it.each([
    ["form", page("<form action='/x'></form>"), "tag_form"],
    ["input", page("<INPUT type=text>"), "tag_input"],
    ["password", page('<input type="password">'), "tag_input"],
    ["iframe", page("<iframe src='https://x.example'></iframe>"), "tag_iframe"],
    ["object", page("<object data=x></object>"), "tag_object"],
    ["embed", page("<embed src=x>"), "tag_embed"],
    ["base", page("", "<base href='https://evil.example/'>"), "tag_base"],
    ["meta refresh", page("", '<meta content="0;url=https://evil.example" http-equiv=" Refresh ">'), "meta_refresh"],
    ["script with a source", page('<script src="https://cdn.example/x.js"></script>'), "script_src"],
    ["script with a source and no quotes", page("<script/src=//cdn.example/x.js></script>"), "script_src"],
    ["svg script link", page('<svg><script href="//x"></script></svg>'), "unreadable"],
    ["handler", page('<button onclick="go()">x</button>'), "inline_handler"],
    ["handler after a slash", page("<img/onerror=alert(1) src=x>"), "inline_handler"],
    ["handler after a tag sign in quotes", page('<p title="a>b" onmouseover=x>y</p>'), "inline_handler"],
    ["script address", page('<a href="javascript:alert(1)">x</a>'), "script_url"],
    ["hidden script address", page('<a href=" java&#x09;script&colon;alert(1)">x</a>'), "script_url"],
    ["html data address", page('<a href="data:text/html,<b>x">x</a>'), "script_url"],
    ["tags inside noscript", page('<noscript><meta http-equiv="refresh" content="0"></noscript>'), "meta_refresh"],
    ["tags inside an svg title", page("<svg><title><img src=x onerror=alert(1)></title></svg>"), "inline_handler"],
    ["handler after an odd comment", page("<!--><img src=x onerror=alert(1)>-->"), "inline_handler"],
    ["open quote", page('<a href="x>y</a>'), "unreadable"],
    ["script that never ends", "<script>1", "unreadable"],
    ["comment in a script", page("<script><!-- <script> </script>"), "unreadable"],
    ["huge page", page("a".repeat(MAX_HTML_BYTES)), "too_large"],
  ])("refuses %s", (_name, html, problem) => {
    expect(guardHtml(html, false)).toEqual({ ok: false, problem })
  })

  it("accepts a normal page, and does not read user text as tags", () => {
    const html = page(
      '<a href="https://github.com/alex">Code</a><p>I wrote &lt;form onsubmit=x&gt; and javascript: tips, 3 < 4</p><style>a>b{color:red}</style><img src="data:image/png;base64,AA==" alt="">',
    )
    expect(guardHtml(html, false).ok).toBe(true)
  })
})

describe("security headers", () => {
  it("allows only the exact inline scripts of this page", () => {
    const one = "var a = 1 < 2;\n"
    const two = "console.log('</b>')"
    const headers = headersOf(page(`<script>${one}</script><script type="module">${two}</script><script type="application/ld+json">{"name":"Alex"}</script>`))
    const policy = headers["Content-Security-Policy"].split("; ")
    expect(policy).toContain(`script-src ${sha(one)} ${sha(two)}`)
    expect(policy).toEqual(expect.arrayContaining([
      "default-src 'none'", "style-src 'unsafe-inline' https://fonts.googleapis.com", "font-src https://fonts.gstatic.com",
      "img-src 'self' data: https://avatars.githubusercontent.com", "connect-src 'none'", "form-action 'none'", "base-uri 'none'", "frame-ancestors 'none'", "object-src 'none'",
    ]))
    expect(headers).toMatchObject({ "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex, nofollow" })
    expect(headers["Referrer-Policy"] && headers["Permissions-Policy"] && headers["Strict-Transport-Security"]).toBeTruthy()
  })

  it("hashes a script the way a browser does when lines end with CRLF", () => {
    expect(headersOf(page("<script>a()\r\nb()</script>"))["Content-Security-Policy"]).toContain(sha("a()\nb()"))
  })

  it("allows no script at all when the page has none, and lets search engines in only when asked", () => {
    const headers = headersOf(page("<p>Hi</p>"), true)
    expect(headers["Content-Security-Policy"]).toContain("script-src 'none'")
    expect(headers).not.toHaveProperty("X-Robots-Tag")
  })

  it("applies them to every path of the deployment", () => {
    expect(JSON.parse(deploymentConfig([{ key: "A", value: "b" }]))).toMatchObject({ headers: [{ source: "/(.*)", headers: [{ key: "A", value: "b" }] }] })
  })
})

it("finds the build id only in the real tag", () => {
  expect(readBuildId('<meta name="personaai-build" content="0123456789abcdef">')).toBe("0123456789abcdef")
  expect(readBuildId('<p>&lt;meta name="personaai-build" content="0123456789abcdef"&gt;</p>')).toBeNull()
})
