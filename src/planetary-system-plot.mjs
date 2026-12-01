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

import { EVEREST } from "./horizons-planets.mjs";

/**
 * @file planetary-system-plot.mjs
 * @brief Planet definitions and ASCII rendering for planetary systems.
 * @details Exports supported planet and satellite metadata through
 * `resolvePlanet()`, and renders planet-centered ecliptic XY projections in
 * kilometers through `renderPlanetarySystem()`. The renderer auto-fits the
 * plotted objects, adjusts for terminal character proportions, and displays
 * a legend and coordinate readout beside the plot. Objects sharing a grid
 * cell are indicated with `@`.
 */

/**
 * @brief Planet definitions and supported natural satellites.
 * @details Keys are lowercase names used by `resolvePlanet()`. Each entry
 * contains the display name, Horizons center ID, and satellite metadata.
 * Satellite IDs and markers are used when requesting and rendering positions.
 *
 * @type {Object<string, {
 *   name: string,
 *   centerId: string,
 *   moons: Array<{name: string, id: string, marker: string}>
 * }>}
 */
const PLANETS = {
  mercury: { name: "Mercury", centerId: "199", moons: [] },
  venus: { name: "Venus", centerId: "299", moons: [] },
  earth: {
    name: "Earth",
    centerId: "399",
    moons: [{ name: "Moon", id: "301", marker: "L" }],
  },
  mars: {
    name: "Mars",
    centerId: "499",
    moons: [
      { name: "Phobos", id: "401", marker: "F" },
      { name: "Deimos", id: "402", marker: "D" },
    ],
  },
  jupiter: {
    name: "Jupiter",
    centerId: "599",
    moons: [
      { name: "Io", id: "501", marker: "I" },
      { name: "Europa", id: "502", marker: "E" },
      { name: "Ganymede", id: "503", marker: "G" },
      { name: "Callisto", id: "504", marker: "C" },
      { name: "Amalthea", id: "505", marker: "A" },
      { name: "Thebe", id: "514", marker: "T" },
    ],
  },
  saturn: {
    name: "Saturn",
    centerId: "699",
    moons: [
      { name: "Mimas", id: "601", marker: "M" },
      { name: "Enceladus", id: "602", marker: "E" },
      { name: "Tethys", id: "603", marker: "T" },
      { name: "Dione", id: "604", marker: "D" },
      { name: "Rhea", id: "605", marker: "R" },
      { name: "Titan", id: "606", marker: "A" },
      { name: "Iapetus", id: "608", marker: "I" },
    ],
  },
  uranus: {
    name: "Uranus",
    centerId: "799",
    moons: [
      { name: "Ariel", id: "701", marker: "A" },
      { name: "Umbriel", id: "702", marker: "U" },
      { name: "Titania", id: "703", marker: "T" },
      { name: "Oberon", id: "704", marker: "O" },
      { name: "Miranda", id: "705", marker: "M" },
    ],
  },
  neptune: {
    name: "Neptune",
    centerId: "899",
    moons: [
      { name: "Triton", id: "801", marker: "T" },
      { name: "Nereid", id: "802", marker: "N" },
      { name: "Proteus", id: "808", marker: "Q" },
    ],
  },
  pluto: {
    name: "Pluto",
    centerId: "999",
    moons: [
      { name: "Charon", id: "901", marker: "C" },
      { name: "Nix", id: "902", marker: "N" },
      { name: "Hydra", id: "903", marker: "H" },
      { name: "Kerberos", id: "904", marker: "K" },
      { name: "Styx", id: "905", marker: "S" },
    ],
  },
};

/**
 * @brief Resolves a planet name to its configuration.
 * @details Trims surrounding whitespace and performs a case-insensitive
 * lookup using the supported planet keys.
 *
 * @param {string} name Planet name to resolve.
 * @returns {{name: string, centerId: string, moons: Array<{name: string, id: string, marker: string}>}}
 * The matching planet configuration.
 * @throws {Error} If the name is not supported.
 */
export function resolvePlanet(name) {
  const key = String(name ?? "").trim().toLowerCase();
  const planet = PLANETS[key];

  if (!planet) {
    throw new Error(
      `Unknown planet "${name}". Choose: ${Object.keys(PLANETS).join(", ")}`,
    );
  }

  return planet;
}

/**
 * @brief Repeatedly fetches and reports ephemeris positions for a planet.
 * @details Calls the supplied fetcher immediately, then again after each
 * request completes. This avoids overlapping requests and uses each fetched
 * result as-is; it does not interpolate or advance coordinates locally.
 *
 * @param {string} name Planet name accepted by resolvePlanet().
 * @param {Object} options Tracking options.
 * @param {(planet: Object) => Promise<Object>} options.fetchEphemeris
 * Fetcher that returns fresh planetary-system data from ephemeris sources.
 * @param {(data: Object) => void} options.onUpdate Called with each fetched
 * planetary-system result.
 * @param {(error: Error) => void} [options.onError] Called if a fetch fails.
 * @param {number} [options.intervalMs=60000] Delay between completed fetches,
 * in milliseconds. Must be a positive finite number.
 * @returns {() => void} Stops future fetches. An in-progress fetch is allowed
 * to finish, but its result will not be sent to onUpdate after stopping.
 * @throws {TypeError} If required callbacks are missing or invalid.
 * @throws {RangeError} If intervalMs is not a positive finite number.
 */
export function trackPlanetarySystem(
  name,
  {
    fetchEphemeris,
    onUpdate,
    onError = error => console.error(error),
    intervalMs = 60_000,
  } = {},
) {
  const planet = resolvePlanet(name);

  if (typeof fetchEphemeris !== "function") {
    throw new TypeError("fetchEphemeris must be a function");
  }
  if (typeof onUpdate !== "function") {
    throw new TypeError("onUpdate must be a function");
  }
  if (typeof onError !== "function") {
    throw new TypeError("onError must be a function");
  }
  if (!Number.isFinite(intervalMs) || intervalMs <= 0) {
    throw new RangeError("intervalMs must be a positive finite number");
  }

  let stopped = false;
  let timer;

  async function refresh() {
    try {
      const data = await fetchEphemeris(planet);
      if (!stopped) onUpdate(data);
    }
    catch (error) {
      if (!stopped) onError(error);
    }
    finally {
      if (!stopped) timer = setTimeout(refresh, intervalMs);
    }
  }

  void refresh();

  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}

/**
 * @brief Renders a planetary system as a two-dimensional ASCII plot.
 * @details Projects the planet and its satellites onto an ecliptic XY plane
 * in kilometers. The planet is plotted at the origin; the view is scaled to
 * fit the outermost satellite. A legend and coordinate readout are placed
 * beside the plot. Objects that occupy the same grid cell are shown as `@`.
 *
 * @param {Object} data Planetary-system data to render.
 * @param {{name: string}} data.planet The planet being plotted.
 * @param {string} data.epochUTC Epoch associated with the position data.
 * @param {Array<{
 *   name: string,
 *   marker: string,
 *   positionKm: {x: number, y: number}
 * }>} data.objects Objects to plot. The first entry is expected to represent
 * the planet at the origin; remaining entries are satellites.
 * @param {Object} [options={}] Plot layout options.
 * @param {number} [options.width=91] Plot width in character columns.
 * @param {number} [options.height=46] Plot height in character rows.
 * @param {number} [options.panelWidth=58] Panel width in character columns; the
 * legend and coordinate readout are wrapped to fit this width.
 * @param {number} [options.colsPerRow=2] Horizontal character columns per
 * vertical plot row, used to correct for terminal character proportions.
 * @param {Object} [options.observer] Observer geodetic coordinates recorded
 * with plotted-coordinate metadata; defaults to the Mount Everest reference.
 * @param {Object} [options.probe] Probe sink used to record plotted
 * coordinates.
 * @returns {string} The formatted ASCII plot and information panel.
 * @throws {RangeError} If the plot dimensions or `colsPerRow` value are
 * invalid.
 */
/**
 * @brief Wraps a panel information line to at most `maxWidth` characters.
 * @details Greedy word wrap; overlong tokens are hard-split. Lines within the
 * limit are returned as a single-element array.
 *
 * @param {string} line Panel text line (legend, readout, or epoch).
 * @param {number} maxWidth Maximum allowed panel line width in characters.
 * @returns {string[]} Wrapped panel lines, each no longer than `maxWidth`.
 */
function wrapPanelLine(line, maxWidth) {
  const text = (line ?? "").trim();
  if (text.length <= maxWidth) {
    return [text];
  }

  const words = text.split(/\s+/).filter(Boolean);
  const lines = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;

    if (candidate.length <= maxWidth) {
      current = candidate;
      continue;
    }

    if (current) {
      lines.push(current);
    }

    if (word.length > maxWidth) {
      let remaining = word;
      while (remaining.length > maxWidth) {
        lines.push(remaining.slice(0, maxWidth));
        remaining = remaining.slice(maxWidth);
      }
      current = remaining;
    }
    else {
      current = word;
    }
  }

  if (current) {
    lines.push(current);
  }

  return lines.length > 0 ? lines : [text];
}

export function renderPlanetarySystem(
  data,
  {
    width = 91,
    height = 46,
    panelWidth = 58,
    colsPerRow = 2,
    observer = EVEREST,
    probe,
  } = {},
) {
  if (!data?.epochUTC || !Array.isArray(data.objects)) {
    throw new TypeError(
      "Expected the object returned by fetchPlanetarySystem()",
    );
  }
  if (width < 21 || height < 11 || panelWidth < 40) {
    throw new RangeError("Use width >= 21, height >= 11, and panelWidth >= 40");
  }
  if (!Number.isFinite(colsPerRow) || colsPerRow <= 0) {
    throw new RangeError("colsPerRow must be a positive number");
  }

  const displayObserver = {
    latitude: observer?.latitude ?? observer?.latitudeDeg ?? 0,
    longitude: observer?.longitude ?? observer?.longitudeEastDeg ?? 0,
    altitudeKm: observer?.altitudeKm ?? 0,
  };

  const centerX = Math.floor(width / 2);
  const centerY = Math.floor(height / 2);
  const satellites = data.objects.slice(1);

  const maxAbsX = Math.max(
    0,
    ...satellites.map(object => Math.abs(object.positionKm.x)),
  );
  const maxAbsY = Math.max(
    0,
    ...satellites.map(object => Math.abs(object.positionKm.y)),
  );

  const horizontalCells = Math.max(
    1,
    Math.min(centerX - 1, width - 1 - centerX),
  );
  const verticalCells = Math.max(
    1,
    Math.min(centerY - 1, height - 1 - centerY),
  );

  const kmPerRow = Math.max(
    maxAbsY / verticalCells,
    (maxAbsX * colsPerRow) / horizontalCells,
    1,
  );

  const grid = Array.from({ length: height }, () =>
    Array.from({ length: width }, () => " "));

  for (let col = 0; col < width; col++) grid[centerY][col] = "-";
  for (let row = 0; row < height; row++) grid[row][centerX] = "|";
  grid[centerY][centerX] = "+";

  const occupied = new Set();

  for (const object of data.objects) {
    const col = Math.round(
      centerX + (colsPerRow * object.positionKm.x) / kmPerRow,
    );
    const row = Math.round(centerY - object.positionKm.y / kmPerRow);

    if (row < 0 || row >= height || col < 0 || col >= width) continue;

    probe?.recordPlotted?.({
      epochUTC: data.epochUTC,
      observer: displayObserver,
      name: object.name,
      marker: object.marker,
      positionKm: { x: object.positionKm.x, y: object.positionKm.y },
    });

    const key = `${row},${col}`;
    if (occupied.has(key)) {
      grid[row][col] = "@";
    }
    else {
      occupied.add(key);
      grid[row][col] = object.marker;
    }
  }

  const symbolKey = [
    `Planetary system: ${data.planet.name}`,
    "Legend: P = planet; @ = shared grid cell",
    ...satellites.map(moon => `${moon.marker} = ${moon.name}`),
    "",
  ];

  const positionReadout = [
    "Projected ecliptic coordinates (km)",
    `Epoch: ${data.epochUTC} UTC`,
    ...(observer
      ? [
        `Observer: ${displayObserver.latitude}, ${displayObserver.longitude}, ${displayObserver.altitudeKm} km`,
      ]
      : []),
    ...data.objects.map(object =>
      `${object.marker} ${object.name.padEnd(10)} `
      + `x=${object.positionKm.x.toFixed(0)} km,\t`
      + `y=${object.positionKm.y.toFixed(0)} km`),
    "",
    `Scale: ${kmPerRow.toFixed(0)} km per row`,
    `Horizontal: ${colsPerRow.toFixed(2)} character columns per row`,
  ];

  const panelLines = [
    ...symbolKey,
    ...positionReadout,
  ];

  const formattedPanelLines = panelLines.flatMap(line => wrapPanelLine(line, panelWidth));

  const plotRows = [
    `${data.planet.name}-centered ecliptic XY projection (km; z omitted)`,
    ...grid.map(row => row.join("").replace(/\s+$/, "")),
  ].map(line => line.padEnd(width));

  const rowCount = Math.max(plotRows.length, formattedPanelLines.length);
  return Array.from({ length: rowCount }, (_, row) => {
    const plot = plotRows[row] ?? "".padEnd(width);
    const panel = formattedPanelLines[row] ?? "";
    return `${plot}    ${panel}`;
  }).join("\n");
}
