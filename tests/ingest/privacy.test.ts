import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { LLMClient } from "@/lib/llm/types"
import { freshIp, postRequest } from "../helpers/e2e"

const llmState = vi.hoisted(() => ({ client: null as unknown }))
vi.mock("@/lib/llm", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/llm")>()), getLLMClient: () => llmState.client }))

import { POST as github } from "@/app/api/github/route"
import { POST as importRepos } from "@/app/api/import/repos/route"
import { POST as importResume } from "@/app/api/import/resume/route"
import { POST as parseResume } from "@/app/api/parse-resume/route"

const MARKER = "Zebrafinch"

let logged: string[]

beforeEach(() => {
  logged = []
  for (const method of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      logged.push(...args.map((arg) => (arg instanceof Error ? `${arg.stack} ${JSON.stringify(arg)}` : String(arg))))
    })
  }
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

/** A one-page PDF. `content` is the raw page content, so a test can also put nonsense in it. */
function pdf(content: string): string {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ]
  let body = "%PDF-1.4\n"
  const offsets = objects.map((object, index) => {
    const offset = body.length
    body += `${index + 1} 0 obj\n${object}\nendobj\n`
    return offset
  })
  const start = body.length
  return `${body}xref\n0 6\n0000000000 65535 f \n${offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF`
}

function upload(content: string | Uint8Array<ArrayBuffer>, type = "application/pdf"): Request {
  const form = new FormData()
  form.set("file", new File([content], `${MARKER}.pdf`, { type }))
  return new Request("http://localhost/api/parse-resume", { method: "POST", body: form, headers: { "x-forwarded-for": freshIp() } })
}

describe("resume text never reaches the logs or an error", () => {
  it("reads a good PDF, and keeps the parser's warnings about its content quiet", async () => {
    const response = await parseResume(upload(pdf(`BT /F1 12 Tf 10 100 Td (Dana ${MARKER}) Tj ET ${MARKER}`)))
    expect(response.status).toBe(200)
    expect(response.headers.get("cache-control")).toBe("no-store")
    expect(await response.json()).toEqual({ text: `Dana ${MARKER}` })
    expect(logged.join("\n")).not.toContain(MARKER)
  })

  it("says nothing about the content of a PDF it cannot read", async () => {
    const broken = pdf(`(${MARKER}) Tj`).replace("/Type /Catalog", `/Type /${MARKER}`).replace("startxref", `${MARKER} startxref`).replace("/Pages 2 0 R", `/Pages /${MARKER}`)
    const response = await parseResume(upload(broken))
    expect(response.status).toBe(422)
    expect(`${await response.text()}\n${logged.join("\n")}`).not.toContain(MARKER)
    expect(logged.join("\n")).not.toMatch(/ at .*:\d+/)
  })

  it("refuses other files, a missing file and a file over 5 MB without quoting them", async () => {
    const answers = [
      await parseResume(upload(`${MARKER} is not a PDF`)),
      await parseResume(upload(pdf(MARKER), "text/plain")),
      await parseResume(postRequest("/api/parse-resume", { text: MARKER })),
      await parseResume(upload(new Uint8Array(5 * 1024 * 1024 + 1))),
      await parseResume(upload(new Uint8Array(6 * 1024 * 1024))),
    ]
    expect(answers.map((response) => response.status)).toEqual([400, 400, 400, 413, 413])
    for (const response of answers) expect(await response.text()).not.toContain(MARKER)
    expect(logged.join("\n")).not.toContain(MARKER)
  })

  it("hides what a failing model client says about the resume", async () => {
    llmState.client = {
      generate: async (request) => {
        throw new Error(`request failed for prompt: ${request.prompt}`)
      },
    } satisfies LLMClient
    const response = await importResume(postRequest("/api/import/resume", { text: `Dana ${MARKER}, engineer` }))
    expect(response.status).toBe(500)
    expect(`${await response.text()}\n${logged.join("\n")}`).not.toContain(MARKER)
  })
})

describe("other errors", () => {
  it("hides why an upload broke off", async () => {
    for (const handler of [github, importRepos, importResume, parseResume]) {
      const body = new ReadableStream({ start: (controller) => controller.error(new Error(`socket closed ${MARKER}`)) })
      const init: RequestInit & { duplex: "half" } = { method: "POST", body, duplex: "half", headers: { "x-forwarded-for": freshIp() } }
      const response = await handler(new Request("http://localhost/api/test", init))
      expect(response.status).toBeGreaterThanOrEqual(400)
      expect(await response.text()).not.toContain(MARKER)
    }
    expect(logged.join("\n")).not.toContain(MARKER)
  })

  it("the GitHub route never logs or returns a raw error", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new Error(`connect failed ${MARKER}`)
    }))
    const response = await github(postRequest("/api/github", { username: "dana" }))
    expect(response.status).toBe(500)
    expect(`${await response.text()}\n${logged.join("\n")}`).not.toContain(MARKER)
  })

  it("the GitHub route asks for a username", async () => {
    for (const body of [{}, { username: 4 }, { username: "///" }]) expect((await github(postRequest("/api/github", body))).status).toBe(400)
  })
})
