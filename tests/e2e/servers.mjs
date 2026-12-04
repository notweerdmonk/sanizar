/**
 * @file servers.mjs
 * @brief Starts the mock Horizons/Nominatim server and the SPA server for E2E.
 * @details Launches tests/mock_horizons_server.mjs (MOCK_PORT, default 4546)
 * and src/server.mjs (PORT, default 4321) with the API base URLs pointed at
 * the mock, then stays alive until terminated.
 */

import { spawn } from "node:child_process";

const MOCK_PORT = process.env.MOCK_PORT || "4546";
const PORT = process.env.PORT || "4321";
const MOCK_BASE = `http://localhost:${MOCK_PORT}`;

const children = [];

/**
 * @brief Spawns a child process and tracks it for shutdown.
 * @param {string} name Human-readable label.
 * @param {string[]} args Arguments (script path first).
 * @param {Object} env Extra environment variables.
 * @returns {Object} The child process.
 */
function start(name, args, env) {
  const child = spawn(process.execPath, args, {
    env: { ...process.env, ...env },
    stdio: "inherit",
  });
  children.push(child);
  child.on("exit", (code) => {
    console.log(`${name} exited with code ${code}`);
  });
  return child;
}

/**
 * @brief Polls a URL until it responds successfully.
 * @param {string} url URL to poll.
 * @param {number} timeoutMs Maximum wait time.
 * @returns {Promise<void>} Resolves when the URL is reachable.
 */
async function waitFor(url, timeoutMs = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    }
    catch {
      // not up yet
    }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error(`timeout waiting for ${url}`);
}

start("mock", ["tests/mock_horizons_server.mjs"], { MOCK_PORT });
await waitFor(`${MOCK_BASE}/status`);
start("server", ["src/server.mjs"], {
  PORT,
  HORIZONS_API_BASE_URL: MOCK_BASE,
  NOMINATIM_BASE_URL: MOCK_BASE,
});

/**
 * @brief Terminates all child processes.
 * @returns {void}
 */
function shutdown() {
  for (const child of children) {
    if (!child.killed) child.kill("SIGTERM");
  }
  process.exit(0);
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
