import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";

const MOCK_PORT = Number(process.env.MOCK_PORT || 4546);
const SERVER_PORT = Number(process.env.PORT || 4321);
const BASE = `http://localhost:${SERVER_PORT}`;
const MOCK_BASE = `http://localhost:${MOCK_PORT}`;

let mock;
let server;

function waitFor(url, timeoutMs = 10000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const tick = async () => {
      try {
        const res = await fetch(url);
        if (res.ok) {
          resolve();
          return;
        }
      }
      catch {
        // ignore; server not up yet
      }
      if (Date.now() - start > timeoutMs) {
        reject(new Error(`timeout waiting for ${url}`));
        return;
      }
      setTimeout(tick, 100);
    };
    tick();
  });
}

before(async () => {
  mock = spawn(process.execPath, ["tests/mock_horizons_server.mjs"], {
    env: { ...process.env, MOCK_PORT: String(MOCK_PORT) },
    stdio: "ignore",
  });
  await waitFor(`${MOCK_BASE}/status`);
  server = spawn(process.execPath, ["src/server.mjs"], {
    env: {
      ...process.env,
      PORT: String(SERVER_PORT),
      HORIZONS_API_BASE_URL: MOCK_BASE,
      NOMINATIM_BASE_URL: MOCK_BASE,
    },
    stdio: "ignore",
  });
  await waitFor(BASE);
});

after(() => {
  if (server) server.kill();
  if (mock) mock.kill();
});

test("GET / serves the SPA with zoom controls", async () => {
  const res = await fetch(BASE);
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /id="zoom-in"/);
  assert.match(html, /id="zoom-out"/);
  assert.match(html, /id="reset-zoom"/);
});

test("served HTML includes ASCII SVG whitespace and download naming", async () => {
  const res = await fetch(BASE);
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /xml:space/);
  assert.match(html, /white-space/);
  assert.match(html, /sanizar-solar-system/);
  assert.match(html, /sanizar-planet-/);
});

test("GET /api/plot solar plot renders", async () => {
  const res = await fetch(`${BASE}/api/plot?mode=solar&render=plot`);
  assert.equal(res.status, 200);
});

test("GET /api/plot planet plot renders", async () => {
  const res = await fetch(`${BASE}/api/plot?mode=planet&render=plot&name=mars`);
  assert.equal(res.status, 200);
});

test("GET /api/plot ascii renders", async () => {
  const res = await fetch(`${BASE}/api/plot?mode=solar&render=ascii`);
  assert.equal(res.status, 200);
});

test("GET /api/plot rejects bad mode", async () => {
  const res = await fetch(`${BASE}/api/plot?mode=bogus`);
  assert.equal(res.status, 400);
});
