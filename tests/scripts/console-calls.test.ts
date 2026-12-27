import fs from "node:fs"
import path from "node:path"
import ts from "typescript"
import { describe, expect, it } from "vitest"

/*
 * A log line must not hold what a person typed, an id, a secret, or an error object: the message of an error
 * can repeat any of them. This reads every console call in app/api, lib and proxy.ts.
 */

const ROOTS = ["app/api", "lib", "proxy.ts"]
// lead: empty this after merging hardening/applications, which removes these calls.
const WAITING_FOR_MERGE = ["app/api/github/route.ts", "app/api/parse-resume/route.ts"]

/** Parts of an error that are short words from our own code or from the platform. */
const SAFE_PARTS = new Set(["name", "code", "reason", "status", "kind"])
const UNSAFE_PARTS = new Set(["message", "stack", "cause", "body", "text", "prompt", "secret", "token", "vaultId", "postingText", "resumeText"])
const UNSAFE_NAMES = new Set(["body", "request", "req", "vault", "vaultId", "secret", "token", "prompt", "html", "resumeText", "postingText", "jobText"])

function sourceFiles(root: string): string[] {
  const full = path.join(process.cwd(), root)
  if (fs.statSync(full).isFile()) return [full]
  return fs.readdirSync(full, { recursive: true, encoding: "utf8" }).filter((file) => /\.tsx?$/.test(file)).map((file) => path.join(full, file))
}

function caughtNames(source: ts.SourceFile): Set<string> {
  const names = new Set<string>()
  const visit = (node: ts.Node) => {
    if (ts.isCatchClause(node) && node.variableDeclaration && ts.isIdentifier(node.variableDeclaration.name)) names.add(node.variableDeclaration.name.text)
    // A helper such as failure(error: unknown) gets the caught error as a parameter.
    if (ts.isParameter(node) && ts.isIdentifier(node.name) && (node.type?.kind === ts.SyntaxKind.UnknownKeyword || /^(e|err|error)$/.test(node.name.text))) names.add(node.name.text)
    ts.forEachChild(node, visit)
  }
  visit(source)
  return names
}

export function unsafeConsoleCalls(code: string, label = "file.ts"): string[] {
  const source = ts.createSourceFile(label, code, ts.ScriptTarget.Latest, true)
  const caught = caughtNames(source)
  const problems: string[] = []

  const checkValue = (node: ts.Node) => {
    const report = (what: string) => problems.push(`${label}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1} logs ${what}`)
    if (ts.isPropertyAccessExpression(node)) {
      if (UNSAFE_PARTS.has(node.name.text)) return void report(`.${node.name.text}`)
      if (SAFE_PARTS.has(node.name.text)) return
      return checkValue(node.expression)
    }
    // `error instanceof Error` only gives yes or no.
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.InstanceOfKeyword) return
    if (ts.isIdentifier(node) && (caught.has(node.text) || UNSAFE_NAMES.has(node.text))) return void report(node.text)
    ts.forEachChild(node, checkValue)
  }
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.expression.getText() === "console") node.arguments.forEach(checkValue)
    ts.forEachChild(node, visit)
  }
  visit(source)
  return problems
}

describe("console calls", () => {
  it("never pass an error object, its message, a request or personal text", () => {
    const problems = ROOTS.flatMap(sourceFiles).flatMap((file) => unsafeConsoleCalls(fs.readFileSync(file, "utf8"), path.relative(process.cwd(), file)))
      .filter((problem) => !WAITING_FOR_MERGE.some((file) => problem.startsWith(`${file}:`)))
    expect(problems).toEqual([])
  })

  it.each([
    'try { a() } catch (error) { console.error("x", error) }',
    'try { a() } catch (error) { console.error(`x ${String(error)}`) }',
    'try { a() } catch (problem) { console.warn(problem instanceof Error ? problem.message : "x") }',
    'function log(reason: unknown) { console.error(reason) }',
    'console.log("got", body)',
    'console.log(JSON.stringify({ vaultId }))',
    'console.log(session.vaultId)',
  ])("finds %s", (code) => expect(unsafeConsoleCalls(code)).toHaveLength(1))

  it.each([
    'try { a() } catch (error) { console.error("x", error instanceof Error ? error.name : "unknown") }',
    'try { a() } catch (error) { if (error instanceof StorageError) console.error(`x code=${error.code}`) }',
    'console.log("limits", count)',
  ])("allows %s", (code) => expect(unsafeConsoleCalls(code)).toEqual([]))
})
