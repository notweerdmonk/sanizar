/*
 * sanizar - a brilliant vista for the solar system in terminal
 * Copyright (C) 2026 notweerdmonk
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in
 * all copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
*/

/**
 * @file
 * @brief Starts and manages periodic solar-system and planetary-system plot updates.
 *
 * Fetches ephemeris data, renders ASCII plots, and writes changed plots to an
 * output stream. Each updater schedules its next cycle after the current
 * fetch-and-render cycle completes.
 */

import { getPlanetVectors } from "./horizons-planets.mjs";
import { fetchPlanetarySystem } from "./horizons-planets.mjs";
import { renderSolarSystemAscii } from "./solar-system-plot.mjs";
import { renderPlanetarySystem } from "./planetary-system-plot.mjs";
import { resolvePlanet } from "./planetary-system-plot.mjs";

/**
 * @brief Extracts the plot-grid portion of rendered text for comparison.
 * @details Splits the text into lines, removes any content following the
 * ` || ` panel separator on each line, and joins the remaining plot lines.
 * The resulting string can be compared with a previous fingerprint to
 * determine whether the plotted grid has changed.
 *
 * @param {string} plotText Rendered plot and optional panel text.
 * @returns {string} A string representing the plot grid.
 */
function gridFingerprint(plotText) {
  return plotText
    .split("\n")
    .map(line => line.split(" || ")[0])
    .join("\n");
}

/**
 * @brief Starts periodic updates of the solar-system plot.
 * @details The first fetch-and-render cycle begins immediately. After each
 * cycle completes, the next cycle is scheduled `intervalMs` later. The plot
 * is written on the first successful cycle and thereafter only when its grid
 * fingerprint changes.
 *
 * When `output.isTTY` is truthy, the terminal is cleared before writing a
 * changed plot. Errors are passed to `onError`; polling continues after an
 * error unless stopped.
 *
 * @param {Object} [options={}] Updater configuration.
 * @param {number} [options.intervalMs=10800000] Delay in milliseconds between
 * completed update cycles. Must be finite and greater than zero.
 * @param {Object} [options.renderOptions={}] Options forwarded to
 * `renderSolarSystemAscii()`.
 * @param {Object} [options.observer] Observer geodetic coordinates used for
 * topocentric ephemeris queries and plotted-coordinate metadata; defaults to
 * the Mount Everest reference.
 * @param {NodeJS.WritableStream} [options.output=process.stdout] Writable
 * stream used for plot output. May expose an `isTTY` property.
 * @param {Function} [options.onError] Callback invoked when an update cycle
 * fails. Receives the error as its argument.
 * @param {Object} [options.probe] Probe sink used to record tracking results
 * and pass to the renderer.
 * @returns {Function} A function that stops future polling and clears the
 * pending timer.
 * @throws {RangeError} If `intervalMs` is not finite and greater than zero.
 */
export function startPlanetPlotUpdater({
  intervalMs = 3 * 60 * 60 * 1000,
  renderOptions = {},
  observer,
  output = process.stdout,
  onError = error => console.error("Planet plot update failed:", error),
  probe,
} = {}) {
  if (!Number.isFinite(intervalMs) || intervalMs <= 0) {
    throw new RangeError("intervalMs must be a positive number");
  }

  let stopped = false;
  let timer;
  let previousGrid;

  /**
   * @brief Stops future solar-system plot updates.
   * @details Marks the updater as stopped and clears its pending timer.
   * An update already in progress is not cancelled, but it will not schedule
   * another cycle after it completes.
   */
  function stop() {
    stopped = true;
    clearTimeout(timer);
  }

  /**
   * @brief Fetches, renders, and conditionally writes one solar-system update.
   * @details The next update is scheduled only after this cycle finishes,
   * preventing overlapping polling cycles when a fetch or render is slow.
   */
  async function update() {
    if (stopped) return;

    try {
      const ephemeris = await getPlanetVectors({ observer });
      probe?.recordTracking?.(ephemeris);
      const plot = await renderSolarSystemAscii(ephemeris, {
        ...renderOptions,
        observer,
        probe,
      });
      const grid = gridFingerprint(plot);

      /*
       * The first successful cycle draws; later cycles draw only if the
       * plotted markers have changed cells.
       */
      if (previousGrid === undefined || grid !== previousGrid) {
        previousGrid = grid;

        if (output.isTTY) {
          /* Clear terminal and move cursor home */
          output.write("\x1B[3J\x1B[2J\x1B[H");
        }

        output.write(`${plot}\n`);
      }
    }
    catch (error) {
      onError(error);
    }

    /*
     * Schedule after completion so a slow API response can't cause overlapping
     * polling cycles.
     */
    if (!stopped) {
      timer = setTimeout(update, intervalMs);
    }
  }

  void update();
  return stop;
}

/**
 * @brief Starts periodic updates of a selected planetary-system plot.
 * @details Resolves `planetName`, then immediately fetches the planet and
 * satellite positions, renders the system, and writes the plot if its grid
 * differs from the previous successful render. Subsequent cycles are
 * scheduled `intervalMs` after the preceding cycle completes.
 *
 * Satellite positions are rendered in an ecliptic XY projection in kilometers.
 * If an update cycle fails, the error is passed to `onError` and the updater
 * stops; call the returned stop function to cancel a pending cycle.
 *
 * @param {Object} options Updater configuration.
 * @param {string} options.planetName Name of a planet supported by
 * `resolvePlanet()`.
 * @param {number} [options.intervalMs=10800000] Delay in milliseconds between
 * completed update cycles. Must be finite and greater than zero.
 * @param {Object} [options.renderOptions={}] Options forwarded to
 * `renderPlanetarySystem()`.
 * @param {Object} [options.observer] Observer geodetic coordinates recorded
 * with plotted-coordinate metadata; defaults to the Mount Everest reference.
 * @param {NodeJS.WritableStream} [options.output=process.stdout] Writable
 * stream used for plot output. May expose an `isTTY` property.
 * @param {Function} [options.onError] Callback invoked when an update cycle
 * fails. Receives the error as its argument.
 * @param {Object} [options.probe] Probe sink used to record tracking results
 * and pass to the renderer.
 * @returns {Function} A function that stops future polling and clears the
 * pending timer.
 * @throws {Error} If `planetName` is not supported.
 * @throws {RangeError} If `intervalMs` is not finite and greater than zero.
 */
export function startPlanetarySystemPlotUpdater({
  planetName,
  intervalMs = 3 * 60 * 60 * 1000,
  renderOptions = {},
  observer,
  output = process.stdout,
  onError = error =>
    console.error("Planetary-system plot update failed:", error),
  probe,
} = {}) {
  const planet = resolvePlanet(planetName);

  if (!Number.isFinite(intervalMs) || intervalMs <= 0) {
    throw new RangeError("intervalMs must be a positive number");
  }

  let stopped = false;
  let timer;
  let previousGrid;

  /**
   * @brief Stops future planetary-system plot updates.
   * @details Marks the updater as stopped and clears its pending timer.
   * An update already in progress is not cancelled.
   */
  function stop() {
    stopped = true;
    clearTimeout(timer);
  }

  /**
   * @brief Fetches, renders, and conditionally writes one planetary-system update.
   * @details Creates an epoch string for the current cycle, fetches the
   * planetary-system data, and renders the plot. Errors are passed to `onError`;
   * polling continues after an error unless stopped.
   */
  async function update() {
    if (stopped) return;

    try {
      const epochUTC = new Date()
        .toISOString()
        .replace("T", " ")
        .replace(/\.\d{3}Z$/, "");

      const data = await fetchPlanetarySystem(planet, epochUTC, false, probe, observer);
      probe?.recordTracking?.({ ...data, observer });
      const plot = renderPlanetarySystem(data, {
        ...renderOptions,
        observer,
        probe,
      });
      const grid = gridFingerprint(plot);

      if (previousGrid === undefined || grid !== previousGrid) {
        previousGrid = grid;

        if (output.isTTY) {
          /* Clear terminal and move cursor home */
          output.write("\x1B[3J\x1B[2J\x1B[H");
        }

        output.write(`${plot}\n`);
      }
    }
    catch (error) {
      onError(error);
    }

    if (!stopped) {
      timer = setTimeout(update, intervalMs);
    }
  }

  void update();
  return stop;
}
