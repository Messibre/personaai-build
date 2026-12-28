import { afterEach, describe, expect, it } from "vitest"
import { MockClient } from "@/lib/llm/mock"
import { MOCK_LLM_HOOK } from "@/lib/llm/mock-pipeline"
import { extractResume } from "@/lib/ingest/resume"
import { persona } from "../helpers/e2e"

const hooks = globalThis as { [MOCK_LLM_HOOK]?: unknown }
afterEach(() => { delete hooks[MOCK_LLM_HOOK] })

describe("mock pipeline", () => {
  it("reads a fixture resume without inventing or dropping anything", async () => {
    const result = await extractResume(new MockClient(), persona("alex-chen", "resume.txt"))
    if (!result.ok) throw new Error("extraction failed")
    expect(result.data.dropped).toBe(0)
    expect(result.data.experience.map((entry) => entry.company)).toEqual(["DesignOS", "LoomFlow Technologies", "Apex Interactive"])
    expect(result.data.education[0].institution).toBe("University of California, Berkeley")
    expect(result.data.skills.length).toBeGreaterThan(10)
  })

  it("rejects a sentence that adds a word the facts do not have", async () => {
    const reply = await new MockClient().generate({
      system: "You are a strict fact checker.",
      prompt: '<sentence index="0">I built an engine</sentence>\n<facts>\n<fact>Built an engine</fact>\n</facts>\n<sentence index="1">I built a bank</sentence>\n<facts>\n<fact>Built an engine</fact>\n</facts>',
      maxOutputTokens: 100,
    })
    expect(reply.ok && JSON.parse(reply.text)).toEqual({ results: [{ index: 0, supported: true }, { index: 1, supported: false }] })
  })

  it("lets a test script the reply", async () => {
    hooks[MOCK_LLM_HOOK] = () => ({ ok: false, error: { kind: "timeout" } })
    expect(await new MockClient().generate({ prompt: "x", maxOutputTokens: 1 })).toEqual({ ok: false, error: { kind: "timeout" } })
  })
})
