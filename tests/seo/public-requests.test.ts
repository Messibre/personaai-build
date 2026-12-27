import { afterEach, describe, expect, it, vi } from "vitest"
import { requestFit, requestLetter } from "@/components/public/fit-check/request"
import { reportTarget } from "@/components/public/report-target"
import { problemFrom } from "@/components/public/request-problem"

afterEach(() => vi.unstubAllGlobals())

function answerWith(answer: () => Response | Promise<Response>) {
  vi.stubGlobal("window", { sessionStorage: { getItem: () => null } })
  const fetchMock = vi.fn(async (_path: string, _init: RequestInit) => answer())
  vi.stubGlobal("fetch", fetchMock)
  return fetchMock
}

const INPUT = { jobText: "React", githubUsername: "alexchen-ui" }
const WHOLE = { ok: true, analysisId: "a", analysis: {}, compatibility: {}, explanation: {}, selectedProjects: [], requirementChecks: [], summary: {} }

describe("requestFit", () => {
  it("sends the input and returns the report", async () => {
    const fetchMock = answerWith(() => Response.json(WHOLE))
    expect(await requestFit(INPUT)).toEqual({ ok: true, data: WHOLE })
    expect(JSON.parse(String(fetchMock.mock.calls[0][1].body))).toEqual(INPUT)
  })

  it.each([
    [401, "access_code"],
    [429, "limit"],
    [503, "down"],
    [422, "refused"],
  ])("turns %i into the problem %s", async (status, kind) => {
    answerWith(() => Response.json({ error: "x", code: "access_code" }, { status }))
    expect(await requestFit(INPUT)).toMatchObject({ ok: false, problem: { kind } })
  })

  it("says that the site cannot be reached when the request fails", async () => {
    answerWith(() => Promise.reject(new TypeError("Failed to fetch")))
    expect(await requestFit(INPUT)).toMatchObject({ ok: false, problem: { kind: "offline" } })
  })

  it.each([() => new Response("<p>"), () => Response.json({ ok: true }), () => Response.json(null)])("does not show half an answer", async (answer) => {
    answerWith(answer)
    expect(await requestFit(INPUT)).toMatchObject({ ok: false, problem: { kind: "refused" } })
  })

  it("lets a stopped request end without an error message", async () => {
    const controller = new AbortController()
    answerWith(() => {
      controller.abort()
      throw new DOMException("stopped", "AbortError")
    })
    await expect(requestFit(INPUT, controller.signal)).rejects.toThrow("stopped")
  })
})

describe("requestLetter", () => {
  it("shows the reason when the report has ended", async () => {
    answerWith(() => Response.json({ ok: false, error: { code: "ANALYSIS_EXPIRED", message: "This analysis expired." } }, { status: 404 }))
    expect(await requestLetter("a")).toMatchObject({ ok: false, problem: { text: "This analysis expired." } })
  })
})

describe("problemFrom", () => {
  const limited = (seconds: string) => problemFrom(Response.json({}, { status: 429, headers: { "Retry-After": seconds } }))

  it("gives the waiting time in units people use", async () => {
    expect((await limited("40")).text).toContain("40 seconds")
    expect((await limited("600")).text).toContain("10 minutes")
    expect((await limited("40000")).text).toContain("12 hours")
    expect((await limited("")).text).toContain("Wait a moment")
  })

  it("uses the server's own sentence, in both shapes", async () => {
    expect((await problemFrom(Response.json({ error: "Plain" }, { status: 400 }))).text).toBe("Plain")
    expect((await problemFrom(Response.json({ error: { message: "Nested" } }, { status: 400 }))).text).toBe("Nested")
    expect((await problemFrom(new Response("<html>", { status: 502 }))).text).toContain("on our side")
  })
})

describe("reportTarget", () => {
  it.each([
    ["https://alex.vercel.app/#work", "https://alex.vercel.app"],
    ["http://alex.vercel.app/?a=1", "https://alex.vercel.app"],
    [" alex.vercel.app/ ", "alex.vercel.app"],
    ["page_12345678", "page_12345678"],
    ["", ""],
  ])("reads %j as %j", (value, target) => expect(reportTarget(value)).toBe(target))
})
