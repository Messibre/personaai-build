import { expect, JOB, openVault, publish, test, writeJob } from "./support"

/* This server allows 3 new vaults, 3 AI calls and 1 published page a day, and asks for an access code. */
test.describe.configure({ mode: "serial" })

test("without the access code nothing starts", async ({ page }) => {
  for (const [method, path] of [["post", "/api/vault"], ["post", "/api/import/resume"], ["post", "/api/tailor/analyze"], ["post", "/api/questions/draft"], ["post", "/api/generate"]] as const) {
    const answer = await page.request[method](path, { data: {} })
    expect(answer.status(), path).toBe(401)
    expect(await answer.json(), path).toMatchObject({ code: "access_code" })
  }
})

test.describe("with the code", () => {
  test.use({ extraHTTPHeaders: { "x-access-code": "code-for-tests", "x-test-client": "10.77.0.1" } })

  test("the caps of the whole site stop paid work, whoever asks", async ({ page, browser, baseURL }) => {
    const { vault } = await openVault(page.request)
    const first = await writeJob(page.request, vault, JOB.ux)
    expect((await publish(page.request, first)).status).toBe("live")

    // Another person on another address meets the same caps.
    const other = await browser.newContext({ baseURL, extraHTTPHeaders: { "x-access-code": "code-for-tests", "x-test-client": "10.77.0.2" } })
    try {
      const theirs = await openVault(other.request)
      const job = await writeJob(other.request, theirs.vault, JOB.ux)
      const answer = await other.request.post("/api/pages", { data: { applicationId: job.id, applicationVersion: job.version, indexable: false, confirmPublic: true } })
      expect(answer.status()).toBe(429)
      expect(await answer.json()).toMatchObject({ code: "daily_limit" })

      expect((await other.request.post("/api/vault", { data: {} })).status()).toBe(201)
      const full = await page.request.post("/api/vault", { data: {} })
      expect(full.status()).toBe(429)
      expect(await full.json()).toMatchObject({ code: "daily_limit" })
    } finally {
      await other.close()
    }

    // The AI cap: writing stops, and what is saved can still be read.
    let stopped = ""
    for (let attempt = 0; attempt < 4 && !stopped; attempt += 1) {
      await writeJob(page.request, vault, JOB.frontend).catch((error: Error) => void (stopped = error.message))
    }
    expect(stopped).toContain("daily_limit")
    expect((await page.request.get(`/api/applications/${first.id}`)).status()).toBe(200)
  })
})

test("one address cannot try many links", async ({ page }) => {
  const tries: number[] = []
  for (let count = 0; count < 12; count += 1) tries.push((await page.request.post("/api/session", { data: { secret: `guess-${count}`.padEnd(43, "x") } })).status())
  expect(tries.slice(0, 10)).toEqual(Array(10).fill(404))
  expect(tries.slice(10)).toEqual([429, 429])
})

test("one address cannot try many admin tokens", async ({ page }) => {
  const send = (token: string) => page.request.get("/api/admin/metrics", { headers: { authorization: `Bearer ${token}` } })
  for (let count = 0; count < 10; count += 1) expect((await send(`wrong-${count}`)).status()).toBe(401)
  expect((await send("admin-token-for-tests")).status()).toBe(429)
})
