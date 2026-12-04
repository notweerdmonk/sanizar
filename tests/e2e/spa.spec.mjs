/**
 * @file spa.spec.mjs
 * @brief End-to-end tests for the sanizar single-page web app.
 * @details Drives the SPA in a headless browser against the mock
 * Horizons/Nominatim server (started by tests/e2e/servers.mjs).
 */

import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

let consoleErrors = [];
let allowConsoleErrors = false;

test.beforeEach(async ({ page }) => {
  consoleErrors = [];
  allowConsoleErrors = false;
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", error => consoleErrors.push(error.message));
  await page.goto("/");
});

test.afterEach(() => {
  if (!allowConsoleErrors) {
    expect(consoleErrors).toEqual([]);
  }
});

test("initial load shows placeholder and controls", async ({ page }) => {
  await expect(page.locator("#plot-placeholder")).toBeVisible();
  await expect(page.locator("#mode")).toBeVisible();
  await expect(page.locator("#load")).toBeVisible();
  await expect(page.locator("#plot")).toBeHidden();
});

test("solar plot renders as SVG", async ({ page }) => {
  await page.selectOption("#mode", "solar");
  await page.selectOption("#render", "plot");
  await page.click("#load");
  await expect(page.locator("#plot")).toBeVisible();
  await expect(page.locator("#status-text")).not.toContainText("Could not load");
  await expect(page.locator("#caption")).toContainText("Units:");
  await expect(page.locator("#plot circle").first()).toBeVisible();
});

test("ascii toggle renders the pre block", async ({ page }) => {
  await page.selectOption("#mode", "solar");
  await page.selectOption("#render", "ascii");
  await page.click("#load");
  await expect(page.locator("#ascii-plot")).toBeVisible();
  await expect(page.locator("#plot")).toBeHidden();
  await expect(page.locator("#ascii-plot")).not.toBeEmpty();
});

test("planet plot renders the mars scene", async ({ page }) => {
  await page.selectOption("#mode", "planet");
  await page.selectOption("#name", "mars");
  await page.selectOption("#render", "plot");
  await page.click("#load");
  await expect(page.locator("#plot")).toBeVisible();
  await expect(page.locator("#status-text")).toContainText("Mars planetary system");
});

test("vantage accepts a place name and coordinates", async ({ page }) => {
  await page.selectOption("#mode", "solar");
  await page.selectOption("#render", "plot");
  await page.fill("#vantage", "Mount Everest");
  await page.click("#load");
  await expect(page.locator("#plot")).toBeVisible();
  await expect(page.locator("#status-text")).not.toContainText("Could not load");
  await page.fill("#vantage", "27.9881,86.925,8.849");
  await page.click("#load");
  await expect(page.locator("#plot")).toBeVisible();
  await expect(page.locator("#status-text")).not.toContainText("Could not load");
});

test("download plot produces a named SVG with a black background", async ({ page }) => {
  await page.selectOption("#mode", "solar");
  await page.selectOption("#render", "plot");
  await page.click("#load");
  await expect(page.locator("#plot")).toBeVisible();
  const downloadPromise = page.waitForEvent("download");
  await page.click("#download");
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("sanizar-solar-system-plot.svg");
  const path = await download.path();
  const content = await readFile(path, "utf8");
  expect(content).toContain("<svg");
  expect(content).toContain("fill=\"#000000\"");
});

test("download ascii produces a named SVG with preserved whitespace", async ({ page }) => {
  await page.selectOption("#mode", "planet");
  await page.selectOption("#name", "mars");
  await page.selectOption("#render", "ascii");
  await page.click("#load");
  await expect(page.locator("#ascii-plot")).toBeVisible();
  const downloadPromise = page.waitForEvent("download");
  await page.click("#download");
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("sanizar-planet-mars-ascii.svg");
  const path = await download.path();
  const content = await readFile(path, "utf8");
  expect(content).toContain("xml:space=\"preserve\"");
  expect(content).toContain("\u00A0");
});

test("zoom buttons and drag pan change the plot transform", async ({ page }) => {
  await page.selectOption("#mode", "solar");
  await page.selectOption("#render", "plot");
  await page.click("#load");
  await expect(page.locator("#plot")).toBeVisible();
  const layer = page.locator("#plot > g").first();
  const before = await layer.getAttribute("transform");
  await page.click("#zoom-in");
  const afterIn = await layer.getAttribute("transform");
  expect(afterIn).not.toBe(before);
  await page.click("#zoom-out");
  const afterOut = await layer.getAttribute("transform");
  expect(afterOut).not.toBe(afterIn);
  await page.click("#reset-zoom");
  const box = await page.locator("#plot").boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2 + 20);
  await page.mouse.up();
  const afterPan = await layer.getAttribute("transform");
  expect(afterPan).not.toBe(afterOut);
});

test("error path shows could not load", async ({ page }) => {
  allowConsoleErrors = true;
  await page.route(/\/api\/plot(\?|$)/, route => route.fulfill({
    status: 502,
    contentType: "application/json",
    body: JSON.stringify({ error: "mock failure" }),
  }));
  await page.selectOption("#mode", "solar");
  await page.selectOption("#render", "plot");
  await page.click("#load");
  await expect(page.locator("#status-text")).toContainText("Could not load");
  await expect(page.locator("#status")).toHaveClass(/error/);
});
