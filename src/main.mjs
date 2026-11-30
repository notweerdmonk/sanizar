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
    + "  node main.mjs [--solar-system | -ss]\n"
    + "  node main.mjs --planet <name>\n"
    + "  node main.mjs -p <name>",
  );
}

/**
 * @brief Command-line arguments excluding the Node.js executable and script path.
 * @type {string[]}
 */
const args = process.argv.slice(2);

/**
 * @brief The first command-line argument, used to select the plot mode.
 * @type {string|undefined}
 */
const mode = args[0];

const probe = createProbeRecorder();

try {
  if (args.length === 0 || mode === "--solar-system" || mode === "-ss") {
    if (args.length > 1) throw new Error("Unexpected extra arguments");

    stop = startPlanetPlotUpdater({
      intervalMs: 60 * 60 * 1000,
      renderOptions: {
        width: 120,
        panelWidth: 64,
        colsPerRow: 2.2,
      },
      probe,
    });
  }
  else if (mode === "--planet" || mode === "-p") {
    if (args.length !== 2) {
      throw new Error("Provide one planet name after --planet or -p");
    }

    stop = startPlanetarySystemPlotUpdater({
      planetName: args[1],
      intervalMs: 60 * 60 * 1000,
      renderOptions: {
        width: 120,
        panelWidth: 64,
        colsPerRow: 2.2,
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
