import fs from "node:fs"
import http from "node:http"
import path from "node:path"
import type { AddressInfo } from "node:net"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { fetchChecked, type NetPolicy } from "@/lib/security/safe-fetch-core"
import { assertPublicHttpUrl, isPrivateAddress, readLimitedText } from "@/lib/security/safe-fetch"

describe("isPrivateAddress", () => {
  it.each([
    "0.0.0.0", "10.0.0.1", "100.64.0.1", "127.0.0.1", "169.254.169.254", "172.16.0.1", "172.31.255.255", "192.0.0.1", "192.0.2.1",
    "192.88.99.1", "192.168.1.1", "198.18.0.1", "198.19.255.255", "198.51.100.1", "203.0.113.1", "224.0.0.1", "240.0.0.1", "255.255.255.255",
    "::", "::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "::ffff:a9fe:a9fe", "[::ffff:7f00:1]", "::7f00:1", "::127.0.0.1", "64:ff9b::7f00:1",
    "64:ff9b:1::1", "100::1", "2001::1", "2001:db8::1", "2002:7f00:1::", "3fff::1", "5f00::1", "fc00::1", "fd12:3456::1", "fe80::1", "fe80::1%eth0",
    "febf::1", "fec0::1", "ff02::1", "0:0:0:0:0:ffff:0a00:0001",
  ])("blocks %s", (address) => {
    expect(isPrivateAddress(address)).toBe(true)
  })

  it.each(["93.184.216.34", "140.82.112.5", "172.32.0.1", "100.128.0.1", "198.20.0.1", "2606:4700:4700::1111", "2a00:1450:4001:81b::200e"])("allows %s", (address) => {
    expect(isPrivateAddress(address)).toBe(false)
  })
})

describe("assertPublicHttpUrl", () => {
  it.each([
    "http://[::ffff:127.0.0.1]/", "http://[::ffff:169.254.169.254]/", "http://127.1/", "http://2130706433/", "http://0x7f.0.0.1/", "http://localhost/",
    "http://a.localhost/", "https://example.com./", "https://intranet/", "https://printer.local/", "https://db.internal/", "https://my_host.example.com/",
    "https://-bad.example.com/", "https://example.com:8080/", "http://example.com:22/", "https://user:pass@example.com/", "ftp://example.com/", "file:///etc/passwd", "nonsense",
  ])("refuses %s", (url) => {
    expect(() => assertPublicHttpUrl(url)).toThrow()
  })

  it("accepts ordinary addresses on 80 and 443", () => {
    for (const url of ["https://example.com/a?b=c", "http://example.com:80/", "https://jobs.example.co.uk:443/x", "https://93.184.216.34/"]) {
      expect(assertPublicHttpUrl(url)).toBeInstanceOf(URL)
    }
  })
})

describe("the connection", () => {
  let server: http.Server
  let port: number
  let requests: http.IncomingMessage[]
  let answer: (request: http.IncomingMessage, response: http.ServerResponse) => void

  beforeEach(async () => {
    requests = []
    server = http.createServer((request, response) => {
      requests.push(request)
      answer(request, response)
    })
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
    port = (server.address() as AddressInfo).port
  })
  afterEach(() => {
    server.closeAllConnections()
    server.close()
  })

  /** Only this test can say that the local test server is a public address. */
  const policy = (overrides: Partial<NetPolicy> = {}): NetPolicy => ({
    resolve: async () => [{ address: "127.0.0.1", family: 4 }],
    isBlocked: (address) => address !== "127.0.0.1",
    check: (value) => new URL(value),
    ...overrides,
  })

  it("connects to the address that was checked, and looks the name up once", async () => {
    answer = (_request, response) => response.end("hello")
    let lookups = 0
    const net = policy({
      // A rebinding name server: public the first time, private the next.
      resolve: async () => [{ address: ++lookups === 1 ? "127.0.0.1" : "10.0.0.1", family: 4 }],
    })
    const response = await fetchChecked(`http://jobs.example.com:${port}/a?b=1`, {}, net)
    expect(await response.text()).toBe("hello")
    expect(lookups).toBe(1)
    expect(requests[0].headers.host).toBe(`jobs.example.com:${port}`)
    expect(requests[0].headers["accept-encoding"]).toBe("identity")
    expect(requests[0].url).toBe("/a?b=1")
  })

  it("refuses when any address of the name is private", async () => {
    const net = policy({ resolve: async () => [{ address: "127.0.0.1", family: 4 }, { address: "10.0.0.1", family: 4 }] })
    await expect(fetchChecked(`http://jobs.example.com:${port}/`, {}, net)).rejects.toMatchObject({ code: "blocked_host" })
    expect(requests).toHaveLength(0)
  })

  it("checks every redirect and does not carry credentials to another host", async () => {
    answer = (request, response) => {
      if (request.url === "/start") response.writeHead(302, { location: `http://other.example.com:${port}/end` }).end()
      else response.end("end")
    }
    const seen: string[] = []
    const net = policy({ resolve: async (host) => (seen.push(host), [{ address: "127.0.0.1", family: 4 }]) })
    const options = { headers: { Authorization: "Bearer x", Accept: "text/html" } }
    const response = await fetchChecked(`http://jobs.example.com:${port}/start`, options, net)
    expect(await response.text()).toBe("end")
    expect(seen).toEqual(["jobs.example.com", "other.example.com"])
    expect(requests[0].headers.authorization).toBe("Bearer x")
    expect(requests[1].headers.authorization).toBeUndefined()

    const blocked = policy({ resolve: async (host) => [{ address: host.startsWith("other") ? "169.254.169.254" : "127.0.0.1", family: 4 }] })
    await expect(fetchChecked(`http://jobs.example.com:${port}/start`, {}, blocked)).rejects.toMatchObject({ code: "blocked_host" })
    await expect(
      fetchChecked(`http://jobs.example.com:${port}/start`, { isHostAllowed: (host) => host === "jobs.example.com" }, policy()),
    ).rejects.toMatchObject({ code: "host_not_allowed" })
  })

  it("stops after too many redirects", async () => {
    answer = (_request, response) => response.writeHead(302, { location: "/again" }).end()
    await expect(fetchChecked(`http://jobs.example.com:${port}/`, { maxRedirects: 2 }, policy())).rejects.toMatchObject({ code: "too_many_redirects" })
    expect(requests).toHaveLength(3)
  })

  it("stops a body that never ends, by time and by size", async () => {
    answer = (_request, response) => void response.write("first part")
    const slow = await fetchChecked(`http://jobs.example.com:${port}/`, { timeoutMs: 150 }, policy())
    await expect(readLimitedText(slow, 1000)).rejects.toMatchObject({ code: "network" })

    answer = (_request, response) => response.end("x".repeat(5000))
    const large = await fetchChecked(`http://jobs.example.com:${port}/`, {}, policy())
    await expect(readLimitedText(large, 1000)).rejects.toMatchObject({ code: "too_large" })
    const capped = await fetchChecked(`http://jobs.example.com:${port}/`, { maxBytes: 1000 }, policy())
    await expect(capped.text()).rejects.toMatchObject({ code: "too_large" })
  })

  it("times out when the server never answers", async () => {
    answer = () => undefined
    await expect(fetchChecked(`http://jobs.example.com:${port}/`, { timeoutMs: 100 }, policy())).rejects.toMatchObject({ code: "network" })
  })

  it("refuses a compressed answer it did not ask for, and handles an answer without a body", async () => {
    answer = (_request, response) => response.writeHead(200, { "content-encoding": "gzip" }).end("x")
    await expect(fetchChecked(`http://jobs.example.com:${port}/`, {}, policy())).rejects.toMatchObject({ code: "network" })
    answer = (_request, response) => response.writeHead(204).end()
    expect((await fetchChecked(`http://jobs.example.com:${port}/`, {}, policy())).status).toBe(204)
  })
})

it("keeps the injectable core out of product code", () => {
  const files = ["app", "lib", "components"].flatMap((dir) =>
    (fs.readdirSync(dir, { recursive: true }) as string[]).map((name) => path.join(dir, name)).filter((name) => /\.tsx?$/.test(name)),
  )
  const importers = files.filter((file) => /from ["'][^"']*safe-fetch-core["']/.test(fs.readFileSync(file, "utf8")))
  expect(importers).toEqual([path.join("lib", "security", "safe-fetch.ts")])
})
