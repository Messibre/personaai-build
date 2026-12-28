import { isRecord, readJsonBody } from "@/lib/api/read-json"
import { legacyEnabled, publishingAllowed } from "@/lib/security/deployment"
import { ONE_MINUTE_MS, whenEnabled, withGuards } from "@/lib/security/guard"
import { limitResponse, takeDaily } from "@/lib/security/limits"
import { createHash } from "crypto"

const VERCEL_API = "https://api.vercel.com"

const teamId = process.env.VERCEL_TEAM_ID
const teamQuery = teamId ? `?teamId=${encodeURIComponent(teamId)}` : ""

const DEPLOY_FAILED = "The page could not be deployed. Please try again."

interface DeployRequest {
  html: string
  projectName?: string
}

interface FileInfo {
  file: string
  sha: string
  size: number
}

async function waitForReady(deploymentId: string, token: string, maxWaitMs = 90000): Promise<string | null> {
  const start = Date.now()
  const interval = 3000

  while (Date.now() - start < maxWaitMs) {
    await new Promise(r => setTimeout(r, interval))

    try {
      const res = await fetch(`${VERCEL_API}/v13/deployments/${deploymentId}${teamQuery}`, {
        headers: { Authorization: `Bearer ${token}` },
      })

      if (!res.ok) continue

      const data = await res.json()
      const state: string = data.readyState || data.status || ""

      if (state === "READY") {
        // Return the alias URL if available (cleaner), otherwise the deployment URL
        const alias = data.alias?.[0]
        return alias ? `https://${alias}` : `https://${data.url}`
      }

      if (state === "ERROR" || state === "CANCELED") {
        return null
      }
    } catch {
      // continue polling
    }
  }

  return null
}

const MAX_HTML_BYTES = 2 * 1024 * 1024

/** The JSON text is longer than the page, because quotes and line breaks are escaped. */
const MAX_BODY_BYTES = 2 * MAX_HTML_BYTES

/** Spends VERCEL_TOKEN and makes any page public, so it needs its own switch next to the ones for old and new publishing. */
function isLegacyDeployEnabled(): boolean {
  return legacyEnabled() && publishingAllowed() && process.env.ENABLE_LEGACY_DEPLOY === "true"
}

export const POST = whenEnabled(isLegacyDeployEnabled, withGuards(handlePost, { route: "deploy", max: 2, windowMs: ONE_MINUTE_MS, paid: true }))

async function handlePost(request: Request): Promise<Response> {
  try {
    const token = process.env.VERCEL_TOKEN
    if (!token) {
      return Response.json(
        { error: "Deploying is not set up." },
        { status: 500 }
      )
    }

    const body = await readJsonBody(request, MAX_BODY_BYTES)
    if (!body.ok) return body.response
    const { html, projectName }: Partial<DeployRequest> = isRecord(body.data) ? body.data : {}

    if (typeof html !== "string" || html.length < 100) {
      return Response.json({ error: "Invalid HTML content" }, { status: 400 })
    }

    if (Buffer.byteLength(html, "utf-8") > MAX_HTML_BYTES) {
      return Response.json({ error: "Portfolio HTML is too large to deploy" }, { status: 413 })
    }

    // Clean slug: only lowercase letters and hyphens, max 52 chars
    const safeName = (typeof projectName === "string" ? projectName : "portfolio")
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 52) || "my-portfolio"

    const allowed = await takeDaily("publish", { request, max: 5 })
    if (!allowed.ok) return limitResponse(allowed)

    const files: { path: string; content: string }[] = [
      { path: "index.html", content: html },
      {
        path: "vercel.json",
        content: JSON.stringify({ cleanUrls: true, trailingSlash: false, public: true }),
      },
    ]

    // Upload files
    const fileInfos: FileInfo[] = []

    for (const file of files) {
      const content = Buffer.from(file.content, "utf-8")
      const sha = createHash("sha1").update(content).digest("hex")
      const size = content.length

      const uploadRes = await fetch(`${VERCEL_API}/v2/files${teamQuery}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/octet-stream",
          "x-vercel-digest": sha,
          "Content-Length": size.toString(),
        },
        body: content,
      })

      if (!uploadRes.ok && uploadRes.status !== 409) {
        console.error(`[deploy] upload failed status=${uploadRes.status}`)
        return Response.json({ error: DEPLOY_FAILED }, { status: 502 })
      }

      fileInfos.push({ file: file.path, sha, size })
    }

    // Create deployment
    const deployRes = await fetch(`${VERCEL_API}/v13/deployments${teamQuery}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: safeName,
        files: fileInfos,
        projectSettings: { framework: null },
        target: "production",
      }),
    })

    if (!deployRes.ok) {
      console.error(`[deploy] create failed status=${deployRes.status}`)
      return Response.json({ error: DEPLOY_FAILED }, { status: 502 })
    }

    const deployData = await deployRes.json()
    const deploymentId: string = deployData.id
    const immediateUrl = `https://${deployData.url}`

    // Poll until READY (up to 90 seconds)
    const readyUrl = await waitForReady(deploymentId, token)

    return Response.json({
      success: true,
      url: readyUrl || immediateUrl,
      deploymentId,
      projectName: safeName,
      ready: !!readyUrl,
    })
  } catch (err) {
    console.error(`[deploy] failed error=${err instanceof Error ? err.name : "unknown"}`)
    return Response.json({ error: DEPLOY_FAILED }, { status: 500 })
  }
}
