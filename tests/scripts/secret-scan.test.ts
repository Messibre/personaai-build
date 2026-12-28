import { execFileSync, spawnSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { scanFiles, scanPatch, scanText } from "@/scripts/secret-scan.mjs"

// Built from parts, so that this file does not look like it holds secrets.
const FAKES: Record<string, string> = {
  "Google API key": "AIza" + "Sy0123456789abcdefghijklmnopqrstuvw",
  "GitHub token": "ghp" + "_" + "a1B2".repeat(9),
  "Vercel token": "vcp" + "_" + "a1B2".repeat(8),
  "AWS key": "AKIA" + "ABCDEFGHIJKLMNOP",
  "private key": "-----BEGIN " + "RSA PRIVATE KEY-----",
  "value of a secret variable": "UPSTASH_REDIS_REST_TOKEN" + "=AX" + "a1B2".repeat(10),
}
const SCRIPT = path.join(process.cwd(), "scripts", "secret-scan.mjs")

describe("secret scan", () => {
  it.each(Object.entries(FAKES))("finds a %s", (kind, value) => {
    expect(scanText(`first line\nconst x = "${value}"`)).toContainEqual({ line: 2, kind })
  })

  it("leaves empty variables, examples and hashes alone", () => {
    for (const line of ["ADMIN_TOKEN=", 'vi.stubEnv("GITHUB_TOKEN", "test-token")', "ADMIN_TOKEN=correct-horse-battery-staple-token", `sha256 ${"ab12".repeat(16)}`, "process.env.VERCEL_TOKEN"]) {
      expect(scanText(line)).toEqual([])
    }
  })

  it("refuses private environment files, but not the example", () => {
    const read = () => ""
    expect(scanFiles([".env", "app/.env.local", ".env.example", "lib/env.ts"], read).map((finding) => finding.file)).toEqual([".env", "app/.env.local"])
  })

  it("looks at lines a commit added, not at lines it removed", () => {
    const secret = FAKES["GitHub token"]
    expect(scanPatch(`commit ${"a".repeat(40)}\n+++ b/lib/x.ts\n+const a = "${secret}"`)).toEqual([{ file: "aaaaaaaaaaaa lib/x.ts", line: 0, kind: "GitHub token" }])
    expect(scanPatch(`commit ${"a".repeat(40)}\n+++ b/lib/x.ts\n-const a = "${secret}"`)).toEqual([])
  })

  it("fails for a secret that a later commit removed, and does not print it", () => {
    const repo = fs.mkdtempSync(path.join(os.tmpdir(), "secret-scan-"))
    // Git sets these inside a commit hook. They would point this test at the real repository.
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_"))) as NodeJS.ProcessEnv
    const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", ...args], { cwd: repo, env })
    const commit = (text: string) => {
      fs.writeFileSync(path.join(repo, "a.txt"), text)
      git("add", ".")
      git("commit", "-qm", "change")
    }
    git("init", "-q")
    commit("one")
    commit(FAKES["GitHub token"])
    commit("two")
    const run = (...args: string[]) => spawnSync("node", [SCRIPT, ...args], { cwd: repo, encoding: "utf8", env })
    expect(run().status).toBe(0)
    const history = run("--range", "HEAD~2..HEAD")
    expect(history.status).toBe(1)
    expect(history.stderr).toContain("GitHub token")
    expect(history.stderr + history.stdout).not.toContain(FAKES["GitHub token"])
    expect(run("--range", "--output=x").status).not.toBe(0)
    fs.rmSync(repo, { recursive: true, force: true })
  })
})
