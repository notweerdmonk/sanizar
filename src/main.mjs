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
 * @file main.mjs
 * @brief Command-line entry point for the astronomical plot updater.
 * @details Selects either a Sun-centered solar-system plot or a
 * planet-centered planetary-system plot, then starts the corresponding
 * asynchronous updater with a 10-minute refresh interval. Handles Ctrl+C
 * by stopping the active updater and supports command-line usage errors.
 */

import {
  startPlanetPlotUpdater,
  startPlanetarySystemPlotUpdater,
} from "./plot-updater.mjs";
import { createProbeRecorder } from "./probes.mjs";
import { resolveVantage } from "./geocoding.mjs";
import { EVEREST } from "./horizons-planets.mjs";
import readline from "readline";

/**
 * @brief Stops the currently active plot updater.
 * @details Initialized as a no-op so the SIGINT handler can safely call it
 * before an updater has been started.
 * @type {Function}
 */
let stop = () => {};

/**
 * @brief Handles the user interrupt signal.
 * @details Stops the active updater and writes a shutdown message to stdout.
 * @event process#SIGINT
 */
process.on("SIGINT", () => {
  stop();
  process.stdout.write("\nStopped planet plot updater.\n");
});

/**
 * @brief Prints supported command-line usage.
 * @details Writes the usage instructions to stderr.
 * @returns {void}
 */
function usage() {
  console.error(
    "Usage:\n"
    + "  node src/main.mjs [--solar-system | -ss]\n"
    + "  node src/main.mjs --planet <name>\n"
    + "  node src/main.mjs -p <name>\n"
    + "  node src/main.mjs --vantage <name> | -v <name>\n"
    + "  node src/main.mjs --observer <lat>,<lon>,<alt> | -o <lat>,<lon>,<alt>",
  );
}

/**
 * @brief Parses explicit observer coordinates from a comma-separated string.
 * @param {string} input Coordinates string in `"latitude,longitude,altitude"` form.
 * @returns {Object} Observer coordinates with `latitude`, `longitude`, and `altitudeKm`.
 * @throws {Error} If latitude or longitude are not finite numbers or are out of range, or altitude is not a non-negative finite number.
 */
function parseObserverCoordinates(input) {
  const parts = String(input).split(",").map(part => Number(part.trim()));
  const latitude = parts[0];
  const longitude = parts[1];
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    throw new Error("--observer requires latitude,longitude,altitude");
  }
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
    throw new Error("--observer latitude must be within [-90, 90] and longitude within [-180, 180]");
  }
  const altitudeKm = Number(parts[2]);
  if (!Number.isFinite(altitudeKm) || altitudeKm < 0) {
    throw new Error("--observer altitude must be a non-negative finite number");
  }
  return { latitude, longitude, altitudeKm };
}

/**
 * @brief Prompts the user for a vantage point and resolves it.
 * @returns {Promise<Object>} Resolved observer coordinates.
 */
async function promptObserver() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await new Promise(resolve => rl.question("Vantage point (place name or lat,lon,alt): ", resolve));
    const trimmed = answer.trim();
    if (!trimmed) {
      return { ...EVEREST };
    }
    if (trimmed.includes(",")) {
      return parseObserverCoordinates(trimmed);
    }
    const resolved = await resolveVantage(trimmed);
    if (!resolved) {
      throw new Error(`No vantage point found for "${trimmed}"`);
    }
    return resolved;
  }
  finally {
    rl.close();
  }
}

/**
 * @brief Command-line arguments excluding the Node.js executable and script path.
 * @type {string[]}
 */
const args = process.argv.slice(2);

/**
 * @brief Extracts positional arguments from command-line arguments.
 * @details Removes vantage/observer flag tokens together with their consumed
 * values so that the first remaining token can be interpreted as the plot
 * mode (for example, `["--observer", "27.9,86.9,8.8"]` yields no mode).
 * @param {string[]} args Raw command-line arguments.
 * @returns {string[]} Positional arguments in their original order.
 */
function extractPositionalArgs(args) {
  const flags = new Set(["--vantage", "-v", "--observer", "-o"]);
  const positional = [];

  for (let i = 0; i < args.length; i += 1) {
    const token = args[i];

    if (flags.has(token)) {
      i += 1;
      continue;
    }

    positional.push(token);
  }

  return positional;
}

/**
 * @brief The first positional command-line argument, used to select the plot mode.
 * @type {string|undefined}
 */
const mode = extractPositionalArgs(args)[0];

let observer;

const probe = createProbeRecorder();

try {
  const positionalArgs = extractPositionalArgs(args);
  const resolvedMode = mode ?? "--solar-system";
  if (resolvedMode !== "--solar-system" && resolvedMode !== "-ss" && resolvedMode !== "--planet" && resolvedMode !== "-p") {
    throw new Error(`Unknown option: ${resolvedMode}`);
  }

  const vantageIndex = args.findIndex(arg => arg === "--vantage" || arg === "-v");
  const observerIndex = args.findIndex(arg => arg === "--observer" || arg === "-o");
  if (vantageIndex !== -1) {
    const vantageValue = args[vantageIndex + 1];
    if (vantageValue === undefined) {
      throw new Error("--vantage requires a place name or coordinates");
    }
    const resolved = await resolveVantage(vantageValue);
    if (!resolved) {
      throw new Error(`No vantage point found for "${vantageValue}"`);
    }
    observer = resolved;
  }
  else if (observerIndex !== -1) {
    const observerValue = args[observerIndex + 1];
    if (observerValue === undefined) {
      throw new Error("--observer requires latitude,longitude,altitude");
    }
    observer = parseObserverCoordinates(observerValue);
  }
  else {
    observer = await promptObserver();
  }

  if (positionalArgs.length === 0 || mode === "--solar-system" || mode === "-ss") {
    if (positionalArgs.length > 1) throw new Error("Unexpected extra arguments");

    stop = startPlanetPlotUpdater({
      intervalMs: 3 * 60 * 60 * 1000,
      renderOptions: {
        width: 120,
        panelWidth: 64,
        colsPerRow: 2.2,
        observer,
      },
      probe,
    });
  }
  else if (mode === "--planet" || mode === "-p") {
    if (positionalArgs.length !== 2) {
      throw new Error("Provide one planet name after --planet or -p");
    }

    stop = startPlanetarySystemPlotUpdater({
      planetName: positionalArgs[1],
      intervalMs: 3 * 60 * 60 * 1000,
      renderOptions: {
        width: 120,
        panelWidth: 64,
        colsPerRow: 2.2,
        observer,
      },
      probe,
    });
  }
  else {
    throw new Error(`Unknown option: ${mode}`);
  }
}
catch (error) {
  console.error(error.message);
  usage();
  process.exitCode = 2;
}
