import fs from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"

const folder = path.join(process.cwd(), ".github", "workflows")
const workflows = fs.readdirSync(folder).map((name) => ({ name, text: fs.readFileSync(path.join(folder, name), "utf8") }))

describe("GitHub workflows", () => {
  it("pin every action to a full commit, with the version next to it", () => {
    const uses = workflows.flatMap(({ text }) => text.split("\n").filter((line) => /\buses:/.test(line)))
    expect(uses.length).toBeGreaterThan(0)
    for (const line of uses) expect(line).toMatch(/uses: [\w-]+\/[\w./-]+@[0-9a-f]{40} # v\d+\.\d+\.\d+$/)
  })

  it("may only read the repository", () => {
    for (const { name, text } of workflows) {
      expect(text, name).toMatch(/^permissions:\n {2}contents: read$/m)
      expect(text, name).not.toMatch(/: write\b|pull_request_target/)
    }
  })
})
