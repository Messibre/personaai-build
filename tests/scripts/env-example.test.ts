import fs from "node:fs"
import path from "node:path"
import { expect, it } from "vitest"

/** Set by Vercel or Node.js, not by us. The last two are old names that still work. */
const NOT_OURS = new Set(["NODE_ENV", "VERCEL", "VERCEL_ENV", "VERCEL_PROJECT_PRODUCTION_URL", "GEMINI_API_KEY", "GEMINI_TIMEOUT_MS"])

it("lists every environment variable that the code reads, and holds no values for secrets", () => {
  const example = fs.readFileSync(path.join(process.cwd(), ".env.example"), "utf8")
  const listed = new Map(example.split("\n").flatMap((line) => (/^[A-Z]/.test(line) ? [[line.split("=")[0], line.slice(line.indexOf("=") + 1)] as const] : [])))
  const files = ["app", "lib"].flatMap((root) => fs.readdirSync(root, { recursive: true, encoding: "utf8" }).filter((file) => /\.tsx?$/.test(file)).map((file) => path.join(root, file)))
  const used = new Set(files.flatMap((file) => [...fs.readFileSync(file, "utf8").matchAll(/\benv\.([A-Z][A-Z0-9_]+)/g)].map((match) => match[1])))
  expect([...used].filter((name) => !listed.has(name) && !NOT_OURS.has(name))).toEqual([])
  for (const [name, value] of listed) if (/TOKEN|KEY|CODE/.test(name)) expect(value, name).toBe("")
})
