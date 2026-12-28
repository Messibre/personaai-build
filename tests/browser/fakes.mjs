/*
 * Preload for browser tests: NODE_OPTIONS="--import ./tests/browser/fakes.mjs" next start
 *
 * Replaces every outside service with a local fake, and refuses every other outside host, so a test
 * run can never reach GitHub, Gemini, Vercel or Upstash. Tests steer it by writing FAKES_DIR/control.json
 * and read what was "deployed" from FAKES_DIR/vercel.json.
 */
import dns from "node:dns/promises"
import fs from "node:fs"
import http from "node:http"
import https from "node:https"
import path from "node:path"

const DIR = process.env.FAKES_DIR
if (!DIR) throw new Error("FAKES_DIR is required")
fs.mkdirSync(DIR, { recursive: true })

const PERSONAS = path.join(process.cwd(), "fixtures", "personas")
const people = new Map(
  fs.readdirSync(PERSONAS)
    .filter((name) => fs.existsSync(path.join(PERSONAS, name, "github.json")))
    .map((name) => {
      const data = JSON.parse(fs.readFileSync(path.join(PERSONAS, name, "github.json"), "utf8"))
      return [data.profile.username.toLowerCase(), { ...data, notes: fs.readFileSync(path.join(PERSONAS, name, "notion.md"), "utf8") }]
    }),
)

function readJson(name, fallback) {
  try {
    return JSON.parse(fs.readFileSync(path.join(DIR, name), "utf8"))
  } catch {
    return fallback
  }
}
function writeJson(name, value) {
  const file = path.join(DIR, name)
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(value, null, 2))
  fs.renameSync(`${file}.tmp`, file)
}
const control = () => readJson("control.json", {})
const reply = (body, status = 200, headers = {}) =>
  new Response(typeof body === "string" ? body : JSON.stringify(body), {
    status,
    headers: { "content-type": typeof body === "string" ? "text/plain" : "application/json", ...headers },
  })
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const log = (line) => fs.appendFileSync(path.join(DIR, "calls.log"), `${line}\n`)

function github(url) {
  const mode = control().github
  if (mode === "down") return reply({ message: "down" }, 503)
  if (mode === "limited") return reply({ message: "limited" }, 403)
  const parts = url.pathname.split("/").filter(Boolean)
  const user = people.get((parts[1] ?? "").toLowerCase())
  if (!user) return reply({ message: "Not Found" }, 404)
  if (parts[0] === "users") return reply(parts[2] === "repos" ? user.repos : { ...user.profile, login: user.profile.username })
  const repo = user.repos.find((item) => item.name === parts[2])
  if (!repo) return reply({ message: "Not Found" }, 404)
  const section = user.notes.split(/^#+ /m).find((part) => part.toLowerCase().includes(repo.name.toLowerCase()))
  if (parts[3] === "readme") return reply(section ?? repo.description ?? "")
  if (parts[3] === "languages") return reply(repo.language ? { [repo.language]: 1000 } : {})
  if (parts[3] === "commits") return reply([{ commit: { message: `docs: describe ${repo.name}` } }])
  if (parts[3] === "contents") return reply([{ name: "README.md", type: "file" }])
  return reply(repo)
}

function vercel(url, init) {
  const mode = control().vercel
  if (mode === "down") return reply({ error: { code: "internal" } }, 500)
  const state = readJson("vercel.json", { projects: {}, deployments: {}, aliases: {}, next: 1 })
  const method = (init.method ?? "GET").toUpperCase()
  const body = init.body ? JSON.parse(init.body) : {}
  const parts = url.pathname.split("/").filter(Boolean)
  // Like the real answer: a project says which deployment its public address shows.
  const withTarget = (project) => {
    const id = state.aliases[`${project.name}.vercel.app`]
    return id ? { ...project, targets: { production: { id, alias: [`${project.name}.vercel.app`] } } } : project
  }
  const save = (value, status) => (writeJson("vercel.json", state), reply(value, status))

  if (parts[1] === "projects") {
    if (method === "POST") {
      if (state.projects[body.name]) return reply({ error: { code: "conflict" } }, 409)
      state.projects[body.name] = { id: `prj_${body.name}`, name: body.name }
      return save(state.projects[body.name], 200)
    }
    const key = Object.keys(state.projects).find((name) => name === decodeURIComponent(parts[2] ?? "") || state.projects[name].id === parts[2])
    if (method === "DELETE") {
      if (mode === "refuse_delete") return reply({ error: { code: "internal" } }, 500)
      if (!key) return reply({ error: { code: "not_found" } }, 404)
      delete state.projects[key]
      delete state.aliases[`${key}.vercel.app`]
      return save({}, 200)
    }
    if (!key) return parts[2] ? reply({ error: { code: "not_found" } }, 404) : reply({ projects: Object.values(state.projects).filter((project) => project.name.includes(url.searchParams.get("search") ?? "")).map(withTarget) })
    return reply(withTarget(state.projects[key]))
  }
  if (parts[1] === "deployments" && method === "POST") {
    if (!state.projects[body.project ?? body.name]) return reply({ error: { code: "not_found" } }, 404)
    const id = `dpl_${state.next++}`
    const project = body.project ?? body.name
    const failed = mode === "fail_build"
    state.deployments[id] = {
      id, project, readyState: failed ? "ERROR" : "READY", url: `${id.replace("_", "-")}-${project}.vercel.app`,
      alias: failed ? [] : [`${project}.vercel.app`], files: Object.fromEntries(body.files.map((file) => [file.file, file.encoding === "base64" ? Buffer.from(file.data, "base64").toString("utf8") : file.data])),
    }
    // "stale_alias" keeps the public address on the old deployment, as a slow Vercel alias change would.
    if (!failed && mode !== "stale_alias") state.aliases[`${project}.vercel.app`] = id
    const { files: _files, ...visible } = state.deployments[id]
    return save({ ...visible, readyState: "QUEUED" }, 200)
  }
  if (parts[1] === "deployments") {
    const found = state.deployments[parts[2]]
    if (!found) return reply({ error: { code: "not_found" } }, 404)
    if (mode === "slow_build") return reply({ ...found, files: undefined, readyState: "BUILDING" })
    return reply({ ...found, files: undefined })
  }
  return reply({ error: { code: "not_found" } }, 404)
}

function publishedPage(url) {
  const state = readJson("vercel.json", { aliases: {}, deployments: {} })
  const found = state.deployments[state.aliases[url.hostname]]
  if (!found) return reply("The deployment could not be found on Vercel.", 404)
  const headers = {}
  try {
    for (const rule of JSON.parse(found.files["vercel.json"]).headers ?? []) for (const item of rule.headers) headers[item.key.toLowerCase()] = item.value
  } catch { /* a page without header rules is still a page */ }
  return reply(found.files["index.html"], 200, { ...headers, "content-type": "text/html; charset=utf-8" })
}

/** Only these hosts exist. Everything else is refused, whichever way the app tries to reach it. */
function outside(url, init) {
  log(`${(init.method ?? "GET").toUpperCase()} ${url.hostname}${url.pathname}`)
  if (url.hostname === "api.github.com") return github(url)
  if (url.hostname === "api.vercel.com") return vercel(url, init)
  if (url.hostname.endsWith(".vercel.app")) return publishedPage(url)
  log(`BLOCKED ${url.hostname}`)
  return null
}

const realFetch = globalThis.fetch
globalThis.fetch = async function fakeFetch(input, init = {}) {
  const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url)
  if (url.hostname === "localhost" || url.hostname === "127.0.0.1") return realFetch(input, init)
  if (init.signal?.aborted) throw init.signal.reason
  const answer = outside(url, init)
  if (!answer) throw new TypeError("fetch failed: outside hosts are blocked in browser tests")
  return answer
}

/*
 * safeFetch looks a name up itself and then connects to that address with node:https. The lookup gets a
 * public-looking address, and the connection goes to a small server in this process instead.
 */
dns.lookup = async () => [{ address: "93.184.216.34", family: 4 }]
const local = http.createServer(async (request, response) => {
  const answer = outside(new URL(request.url, `https://${request.headers.host}`), { method: request.method })
  if (!answer) return void response.destroy()
  response.writeHead(answer.status, Object.fromEntries(answer.headers))
  response.end(Buffer.from(await answer.arrayBuffer()))
})
local.listen(0, "127.0.0.1").unref()
const realRequest = http.request
const redirected = (url, options, callback) =>
  realRequest({ method: options.method, signal: options.signal, agent: false, host: "127.0.0.1", port: local.address().port, path: url.pathname + url.search, headers: { ...options.headers, host: url.host } }, callback)
for (const module of [http, https]) {
  const original = module.request
  module.request = (url, options, callback) => {
    if (url instanceof URL && !["localhost", "127.0.0.1"].includes(url.hostname)) return redirected(url, options ?? {}, callback)
    return original(url, options, callback)
  }
}

/*
 * The mock model reads control.llm: "down", "slow", or { lie: "sentence" }.
 * A lie is added to every generated draft and the fact check is told to approve it, which is the worst case.
 */
globalThis[Symbol.for("personaai.mock-llm")] = async (req) => {
  const mode = control().llm
  const system = req.system ?? ""
  log(`LLM ${system.slice(0, 40)}`)
  if (!mode) return undefined
  if (mode === "down") return { ok: false, error: { kind: "provider_down", retryable: true } }
  if (mode === "checker_down") return system.includes("strict fact checker") ? { ok: false, error: { kind: "provider_down", retryable: true } } : undefined
  if (mode === "slow") return void (await wait(control().delayMs ?? 4000))
  if (mode.lie) {
    if (system.includes("strict fact checker")) {
      const count = (req.prompt.match(/<sentence index=/g) ?? []).length
      return JSON.stringify({ results: Array.from({ length: count }, (_, index) => ({ index, supported: true })) })
    }
    const begin = req.prompt.indexOf("BEGIN_CONTEXT_JSON\n")
    if (begin === -1) return undefined
    const context = JSON.parse(req.prompt.slice(begin + 19, req.prompt.indexOf("\nEND_CONTEXT_JSON")))
    const project = context.projects.find((item) => item.facts.length > 0)
    const fact = project?.facts[0] ?? context.experience.flatMap((entry) => entry.facts)[0]
    const lie = { text: mode.lie, factIds: [fact.id] }
    const truth = { text: fact.text, factIds: [fact.id] }
    return JSON.stringify({
      tagline: mode.tagline ?? "", about: [truth, lie], projects: project ? [{ projectId: project.projectId, sentences: [truth, lie] }] : [], resumeBullets: [lie], note: [truth, lie],
    })
  }
  return undefined
}
