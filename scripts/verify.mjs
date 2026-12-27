#!/usr/bin/env node

import { spawn } from "node:child_process";
import process from "node:process";

// The steps do not depend on each other, so they run side by side. Output is kept apart and printed per step.
const steps = [
  { name: "Lint", command: "pnpm", args: ["lint"] },
  { name: "TypeScript Check", command: "pnpm", args: ["typecheck"] },
  { name: "Unit & Security Tests", command: "pnpm", args: ["test"] },
  { name: "Boundary Check", command: "node", args: ["scripts/boundary-check.mjs"] },
];

function run(step) {
  const started = Date.now();
  return new Promise((resolve) => {
    const chunks = [];
    const child = spawn(step.command, step.args, { shell: true });
    child.stdout.on("data", (chunk) => chunks.push(chunk));
    child.stderr.on("data", (chunk) => chunks.push(chunk));
    child.on("error", (error) => resolve({ step, code: 1, output: String(error), seconds: 0 }));
    child.on("close", (code) =>
      resolve({ step, code: code ?? 1, output: Buffer.concat(chunks).toString("utf8"), seconds: (Date.now() - started) / 1000 }),
    );
  });
}

console.log("=== Running PersonaAI Verification Suite (pnpm verify) ===\n");
const started = Date.now();
const results = await Promise.all(steps.map(run));

for (const { step, code, output, seconds } of results) {
  console.log(`--- ${step.name}: ${code === 0 ? "passed" : `FAILED (exit code ${code})`} in ${seconds.toFixed(1)}s ---`);
  console.log(output.trimEnd(), "\n");
}

const failed = results.filter((result) => result.code !== 0);
const total = ((Date.now() - started) / 1000).toFixed(1);
if (failed.length > 0) {
  console.error(`✖ Failed: ${failed.map((result) => result.step.name).join(", ")} (${total}s)`);
  process.exit(1);
}
console.log(`✔ All ${steps.length} verification steps passed in ${total}s`);
