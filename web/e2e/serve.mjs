#!/usr/bin/env node
/**
 * Start the dev/e2e stub model and a Gateway serving web/dist, for the Playwright smoke
 * tests. Each start empties web/.e2e-gateway and creates a fresh SQLite database
 * there, so runs never share state. Stops both processes when it is stopped itself.
 */

import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const STUB_PORT = 18190;
const GATEWAY_PORT = 18766;

const root = resolve(import.meta.dirname, "..", "..");
const work = join(root, "web", ".e2e-gateway");
rmSync(work, { recursive: true, force: true });
mkdirSync(work, { recursive: true });
const envFile = join(work, "gateway.env");
writeFileSync(
  envFile,
  [
    `MERTINA_LLM_BASE_URL=http://127.0.0.1:${STUB_PORT}/v1`,
    "MERTINA_LLM_API_KEY=stub",
    "MERTINA_LLM_MODEL=e2e-stub",
    "MERTINA_LLM_STREAM=true",
    "MERTINA_LOG_LEVEL=WARNING",
    `MERTINA_DATABASE_URL=sqlite+aiosqlite:///${join(work, "e2e.sqlite3")}`,
    `MERTINA_GATEWAY_PORT=${GATEWAY_PORT}`,
    "MERTINA_GATEWAY_BOOTSTRAP=true",
    `MERTINA_GATEWAY_STATIC_DIR=${join(root, "web", "dist")}`,
    "",
  ].join("\n"),
);

const children = [
  spawn("uv", ["run", "python", "dev/e2e/stub_model.py", "--port", String(STUB_PORT)], {
    cwd: root,
    stdio: "inherit",
  }),
  spawn(
    "uv",
    [
      "run",
      "python",
      "dev/e2e/serve_gateway.py",
      "--env-file",
      envFile,
      "--trace",
      join(work, "trace.jsonl"),
    ],
    { cwd: root, stdio: "inherit" },
  ),
];

let stopping = false;
function stop(code) {
  if (stopping) {
    return;
  }
  stopping = true;
  for (const child of children) {
    child.kill("SIGTERM");
  }
  process.exit(code);
}

for (const child of children) {
  child.on("exit", (code) => {
    stop(code ?? 1);
  });
}
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    stop(0);
  });
}
