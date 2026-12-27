#!/usr/bin/env node

/*
 * Looks for keys and tokens in the tracked files, or in the lines that a range of commits added:
 *   node scripts/secret-scan.mjs
 *   node scripts/secret-scan.mjs --range <base>..<head>
 * It prints where a secret is and what kind it is. It never prints the secret.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import process from "node:process";
import { pathToFileURL } from "node:url";

const RULES = [
  { kind: "Google API key", pattern: /\bAIza[0-9A-Za-z_-]{35}/ },
  { kind: "GitHub token", pattern: /\b(?:gh[pousr]_[0-9A-Za-z]{36,}|github_pat_[0-9A-Za-z_]{60,})/ },
  { kind: "Vercel token", pattern: /\bvc[pkcair]_[0-9A-Za-z]{24,}/ },
  { kind: "AWS key", pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { kind: "Slack token", pattern: /\bxox[abeoprs]-[0-9A-Za-z-]{20,}/ },
  { kind: "API secret key", pattern: /\bsk-[0-9A-Za-z_-]{32,}/ },
  { kind: "private key", pattern: /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----/ },
  // Our own variables, when a real value stands behind them. Short words and examples are left alone.
  {
    kind: "value of a secret variable",
    pattern:
      /\b(?:UPSTASH_REDIS_REST_TOKEN|KV_REST_API_TOKEN|GEMINI_API_KEY(?:_\d)?|GITHUB_TOKEN|VERCEL_TOKEN|ADMIN_TOKEN|BETA_ACCESS_CODE)["']?\s*[:=]\s*["']?(?=[^\s"']*\d)[0-9A-Za-z_\-+/=]{24,}/,
  },
];

/** Private environment files must not be tracked at all. */
const ENV_FILE = /(?:^|\/)\.env(?!\.example$)(?:\.[^/]*)?$/;

/** An invented person who puts made-up keys in their resume, to test that the app handles it. */
const MADE_UP = "fixtures/personas/malicious/";

/** @param {string} text */
export function scanText(text) {
  return text.split("\n").flatMap((line, index) => RULES.filter((rule) => rule.pattern.test(line)).map(({ kind }) => ({ line: index + 1, kind })));
}

/** @param {string[]} files @param {(file: string) => string} read */
export function scanFiles(files, read) {
  return files.filter((file) => !file.startsWith(MADE_UP)).flatMap((file) =>
    ENV_FILE.test(file) ? [{ file, line: 1, kind: "environment file" }] : scanText(read(file)).map((finding) => ({ file, ...finding })),
  );
}

/** Reads `git log -p` output and looks at added lines only. @param {string} patch */
export function scanPatch(patch) {
  const findings = [];
  let commit = "";
  let file = "";
  for (const line of patch.split("\n")) {
    if (line.startsWith("commit ")) commit = line.slice(7, 19);
    else if (line.startsWith("+++ ")) {
      file = line.replace(/^\+\+\+ (?:b\/)?/, "");
      if (ENV_FILE.test(file)) findings.push({ file: `${commit} ${file}`, line: 0, kind: "environment file" });
    } else if (line.startsWith("+") && !file.startsWith(MADE_UP)) findings.push(...scanText(line.slice(1)).map(({ kind }) => ({ file: `${commit} ${file}`, line: 0, kind })));
  }
  return findings;
}

function git(...args) {
  return execFileSync("git", args, { encoding: "utf8", maxBuffer: 512 * 1024 * 1024 });
}

function main() {
  const at = process.argv.indexOf("--range");
  const range = at > 0 ? process.argv[at + 1] : undefined;
  // A range that starts with a dash would be read by git as an option.
  if (at > 0 && !/^[0-9A-Za-z_./^~-]+$/.test(range ?? "")) throw new Error("--range needs <base>..<head>");
  if (range?.startsWith("-")) throw new Error("--range needs <base>..<head>");

  const files = git("ls-files", "-z").split("\0").filter((file) => file && fs.existsSync(file) && fs.statSync(file).isFile());
  const findings = scanFiles(files, (file) => fs.readFileSync(file, "utf8"));
  if (range) findings.push(...scanPatch(git("log", "-p", "--no-color", "--no-ext-diff", "--format=commit %H", range, "--")));

  for (const { file, line, kind } of findings) console.error(`✖ ${file}${line ? `:${line}` : ""} may hold a secret (${kind})`);
  if (findings.length > 0) process.exit(1);
  console.log(`✔ No secrets in ${files.length} files${range ? " and the given commits" : ""}.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
