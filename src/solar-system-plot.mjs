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
 * @brief Fetches Horizons vectors and renders a Sun-centered ASCII solar-system plot.
 *
 * Uses JPL Horizons ephemerides, converts position vectors to ecliptic XY
 * coordinates, and returns a plot with a coordinate readout.
 *
 * @see https://ssd-api.jpl.nasa.gov/doc/horizons.html
 */

import { EVEREST } from "./horizons-planets.mjs";

/** @brief JPL Horizons API endpoint used to retrieve ephemerides. */
const HORIZONS_API = process.env.HORIZONS_API_BASE_URL || "https://ssd.jpl.nasa.gov/api/horizons.api";

/** @brief Number of kilometers in one astronomical unit. */
const KM_PER_AU = 149_597_870.7;

/**
 * @brief Approximate J2000 obliquity, in radians.
 *
 * Used to rotate ICRF/equatorial position vectors into ecliptic coordinates.
 */
const OBLIQUITY_RAD = (23.4392911 * Math.PI) / 180;

/**
 * @brief Marker characters used for solar-system objects in the plot.
 * @details The Sun's marker is defined separately when the plot is rendered.
 */
const MARKERS = {
  Mercury: "M",
  Venus: "V",
  Earth: "E",
  Mars: "m",
  Jupiter: "J",
  Saturn: "S",
  Uranus: "U",
  Neptune: "N",
  Pluto: "P",
};

/**
 * @brief Parses a full state vector (position and velocity) from a Horizons response.
 * @details Extracts X, Y, Z, VX, VY, and VZ between the `$$SOE` and `$$EOE` markers.
 *
 * @param {string} result Horizons response text containing state-vector data.
 * @param {string} name Object name, used in error messages.
 * @returns {{positionKm: {x: number, y: number, z: number}, velocityKmPerSec: {x: number, y: number, z: number}}}} Parsed position in kilometers and velocity in kilometers per second.
 * @throws {Error} If the response has no vector row or required components cannot be parsed.
 */
function parseHorizonsState(result, name) {
  const start = result.indexOf("$$SOE");
  const end = result.indexOf("$$EOE");

  if (start < 0 || end < 0 || end <= start) {
    throw new Error(`No state-vector rows found for ${name}`);
  }

  const row = result.slice(start + "$$SOE".length, end);

  const number = "[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[Ee][+-]?\\d+)?";
  const positionMatch = row.match(
    new RegExp(
      `\\bX\\s*=\\s*(${number})[\\s\\S]*?\\bY\\s*=\\s*(${number})[\\s\\S]*?\\bZ\\s*=\\s*(${number})`,
      "i",
    ),
  );
  const velocityMatch = row.match(
    new RegExp(
      `\\bVX\\s*=\\s*(${number})[\\s\\S]*?\\bVY\\s*=\\s*(${number})[\\s\\S]*?\\bVZ\\s*=\\s*(${number})`,
      "i",
    ),
  );

  if (!positionMatch || !velocityMatch) {
    throw new Error(`Could not parse Horizons state vector for ${name}`);
  }

  return {
    positionKm: {
      x: Number(positionMatch[1]),
      y: Number(positionMatch[2]),
      z: Number(positionMatch[3]),
    },
    velocityKmPerSec: {
      x: Number(velocityMatch[1]),
      y: Number(velocityMatch[2]),
      z: Number(velocityMatch[3]),
    },
  };
}

/**
 * @brief Fetches an object's geocentric state vector from JPL Horizons.
 * @details Requests a vector relative to Earth's center at the specified
 * calendar epoch, including position and velocity. The returned components are
 * in kilometers and kilometers per second.
 *
 * @param {string} targetId Horizons target identifier.
 * @param {string} name Object name, used in error messages.
 * @param {string} epochUTC Calendar epoch string passed to Horizons.
 * @param {Object} [observer] Observer geodetic coordinates used to request a
 * site-centered (topocentric) vector; defaults to the Mount Everest reference.
 * @returns {Promise<{positionKm: {x: number, y: number, z: number}, velocityKmPerSec: {x: number, y: number, z: number}}}>} The geocentric position and velocity, or the observer-relative position and velocity when an observer is supplied.
 * @throws {Error} If the HTTP request fails, Horizons returns an error, or its
 * response cannot be parsed.
 */
async function fetchGeocentricPosition(targetId, name, epochUTC, observer = EVEREST) {
  const params = new URLSearchParams({
    format: "json",
    COMMAND: `'${targetId}'`,
    MAKE_EPHEM: "'YES'",
    EPHEM_TYPE: "'VECTORS'",
    CENTER: observer ? "'coord@399'" : "'500@399'",
    TLIST: `'${epochUTC}'`,
    TLIST_TYPE: "'CAL'",
    VEC_TABLE: "'2'",
    VEC_CORR: "'NONE'",
    OUT_UNITS: "'KM-S'",
    REF_PLANE: "'FRAME'",
  });

  if (observer) {
    const latitudeDeg = observer.latitudeDeg ?? observer.latitude;
    const longitudeDeg = observer.longitudeEastDeg ?? observer.longitude;
    const altitudeKm = observer.altitudeKm ?? 0;
    params.set("COORD_TYPE", "'GEODETIC'");
    params.set(
      "SITE_COORD",
      `'${longitudeDeg},${latitudeDeg},${altitudeKm}'`,
    );
  }

  const response = await fetch(`${HORIZONS_API}?${params}`);
  if (!response.ok) {
    throw new Error(`Horizons HTTP ${response.status} for ${name}`);
  }

  const payload = await response.json();
  if (payload.error) {
    throw new Error(`Horizons error for ${name}: ${payload.error}`);
  }
  if (typeof payload.result !== "string") {
    throw new Error(`Unexpected Horizons response for ${name}`);
  }

  return parseHorizonsState(payload.result, name);
}

/**
 * @brief Subtracts one three-dimensional vector from another.
 *
 * @param {{x: number, y: number, z: number}} a The vector to subtract from.
 * @param {{x: number, y: number, z: number}} b The vector being subtracted.
 * @returns {{x: number, y: number, z: number}} The vector `a - b`.
 */
function subtract(a, b) {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

/**
 * @brief Converts a position vector to ecliptic XY coordinates in AU.
 * @details Rotates the vector about the X axis using the configured obliquity,
 * omits the resulting Z component, and converts kilometers to AU.
 *
 * @param {{x: number, y: number, z: number}} vectorKm Position vector in
 * kilometers.
 * @returns {{x: number, y: number}} Ecliptic XY coordinates in AU.
 */
function toEclipticXY(vectorKm) {
  const { x, y, z } = vectorKm;
  const cos = Math.cos(OBLIQUITY_RAD);
  const sin = Math.sin(OBLIQUITY_RAD);

  /* Rotate equatorial ICRF coordinates around the X axis. */
  const xEcliptic = x;
  const yEcliptic = y * cos + z * sin;

  return {
    x: xEcliptic / KM_PER_AU,
    y: yEcliptic / KM_PER_AU,
  };
}

/**
 * @brief Converts a velocity vector to ecliptic coordinates in AU.
 * @details Rotates the velocity vector around the X axis using the configured
 * J2000 obliquity, omitting the Z component, and converts kilometers per second
 * to AU per second.
 *
 * @param {{x: number, y: number, z: number}} vectorKmPerSec Velocity in kilometers per second.
 * @returns {{x: number, y: number}} Ecliptic velocity components in AU per second.
 */
function toEclipticVelocity(vectorKmPerSec) {
  const cos = Math.cos(OBLIQUITY_RAD);
  const sin = Math.sin(OBLIQUITY_RAD);

  /* Rotate equatorial ICRF velocity around the X axis. */
  return {
    x: vectorKmPerSec.x,
    y: (vectorKmPerSec.y * cos + vectorKmPerSec.z * sin) / KM_PER_AU,
  };
}

/**
 * @brief Builds a Sun-centered scene for plotting the solar system.
 *
 * Retrieves planetary position vectors, converts the observer-relative
 * positions into Sun-relative ecliptic XY coordinates, and returns them in
 * the shared scene format. Coordinates are expressed in astronomical units
 * (AU), with the Sun at the origin. The scene epoch corresponds to the
 * ephemeris data used for the calculation. When an observer is supplied, the
 * positions are resolved topocentric (relative to the observer) before being
 * expressed in the Sun-relative scene frame.
 *
 * @param {Object} horizonsData Data returned by `getPlanetVectors()`.
 * @param {Object} [observer] Observer geodetic coordinates used to resolve
 * topocentric positions; defaults to the Mount Everest reference.
 * @return {Object} Solar-system scene with `title`, `units`, `epoch`,
 *                  `observer`, and `objects` fields. Each object contains `id`,
 *                  `name`, `label`, `x`, `y`, and `velocityAU`.
 *
 * @throws {Error} If ephemeris data cannot be retrieved or processed.
 */
export async function getSolarSystemScene(horizonsData, observer = EVEREST) {
  if (!horizonsData?.epochUTC || !Array.isArray(horizonsData.planets)) {
    throw new TypeError("Expected the object returned by getPlanetVectors()");
  }

  const epochUTC = horizonsData.epochUTC;

  // Fetch both at the exact epoch used for the planet vectors.
  const [sunState, plutoState] = await Promise.all([
    fetchGeocentricPosition("10", "Sun", epochUTC, observer),
    fetchGeocentricPosition("999", "Pluto", epochUTC, observer),
  ]);

  const objects = [{
    id: "10",
    name: "Sun",
    label: "*",
    x: 0,
    y: 0,
  }];

  for (const planet of horizonsData.planets) {
    const planetVector = planet.fromEverest ?? planet.geocentric;
    if (!planetVector) {
      throw new Error(`Missing geocentric position for ${planet.name}`);
    }

    // Convert observer-relative vectors to Sun-relative vectors, then to ecliptic AU.
    const positionAU = toEclipticXY(
      subtract(planetVector.positionKm, sunState.positionKm),
    );
    const velocityAU = toEclipticVelocity(
      subtract(planetVector.velocityKmPerSec, sunState.velocityKmPerSec),
    );

    objects.push({
      id: planet.id,
      name: planet.name,
      label: MARKERS[planet.name] ?? "?",
      x: positionAU.x,
      y: positionAU.y,
      velocityAU,
    });
  }

  const plutoAU = toEclipticXY(
    subtract(plutoState.positionKm, sunState.positionKm),
  );
  const plutoVelocityAU = toEclipticVelocity(
    subtract(plutoState.velocityKmPerSec, sunState.velocityKmPerSec),
  );
  objects.push({
    id: "999",
    name: "Pluto",
    label: MARKERS.Pluto,
    x: plutoAU.x,
    y: plutoAU.y,
    velocityAU: plutoVelocityAU,
  });

  return {
    title: "Solar system",
    units: "AU",
    epoch: epochUTC,
    observer,
    objects,
  };
}

/**
 * @brief Renders a Sun-centered solar-system plot as ASCII text.
 * @details Accepts the object returned by `getPlanetVectors()` in
 * `horizons-planets.mjs`. Fetches the Sun and Pluto positions for the same
 * epoch, converts the objects' positions to ecliptic XY coordinates in AU,
 * and returns a plot with a legend and coordinate readout.
 *
 * @param {Object} horizonsData Data returned by `getPlanetVectors()`.
 * @param {string} horizonsData.epochUTC Epoch used for the ephemeris data.
 * @param {Array<Object>} horizonsData.planets Planet records, including each
 * planet's geocentric position where required.
 * @param {Object} [options={}] Rendering options.
 * @param {number} [options.width=91] Plot width in character columns.
 * @param {number} [options.height=46] Plot height in character rows.
 * @param {number} [options.panelWidth=58] Panel width in character columns; the
 * legend and coordinate readout are wrapped to fit this width.
 * @param {number} [options.colsPerRow=2] Horizontal character columns per
 * vertical plot row, used for aspect-ratio correction.
 * @param {Object} [options.observer] Observer geodetic coordinates used to
 * build the topocentric scene; defaults to the Mount Everest reference.
 * @param {Object} [options.probe] Probe sink used to record plotted
 * coordinates.
 * @returns {Promise<string>} The formatted ASCII plot and information panel.
 * @throws {TypeError} If `horizonsData` does not have the expected shape.
 * @throws {RangeError} If the plot dimensions or aspect-ratio setting are
 * invalid.
 * @throws {Error} If required planet positions are missing or a Horizons
 * request fails.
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

export async function renderSolarSystemAscii(
  horizonsData,
  {
    width = 91,
    height = 46,
    panelWidth = 58,
    colsPerRow = 2,
    observer = EVEREST,
    probe,
  } = {},
) {
  if (!horizonsData?.epochUTC || !Array.isArray(horizonsData.planets)) {
    throw new TypeError(
      "Expected the object returned by getPlanetVectors()",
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

  const epochUTC = horizonsData.epochUTC;

  const scene = await getSolarSystemScene(horizonsData, observer);
  const objects = scene.objects.map(({ name, label, x, y }) => ({
    name,
    marker: label,
    positionAU: { x, y },
  }));

  for (const object of objects) {
    probe?.recordPlotted?.({
      epochUTC,
      observer: displayObserver,
      name: object.name,
      marker: object.marker,
      positionAU: { x: object.positionAU.x, y: object.positionAU.y },
    });
  }

  const centerX = Math.floor(width / 2);
  const centerY = Math.floor(height / 2);

  const maxAbsX = Math.max(...objects.map(o => Math.abs(o.positionAU.x)), 0);
  const maxAbsY = Math.max(...objects.map(o => Math.abs(o.positionAU.y)), 0);

  /*
   * Two horizontal characters represent roughly one vertical row so the
   * plot keeps a more nearly equal physical scale in both directions.
   */
  const horizontalCells = Math.max(
    1,
    Math.min(centerX - 1, width - 1 - centerX),
  );
  const verticalCells = Math.max(
    1,
    Math.min(centerY - 1, height - 1 - centerY),
  );

  const auPerRow = Math.max(
    maxAbsY / verticalCells,
    (maxAbsX * colsPerRow) / horizontalCells,
    0.01,
  );

  const grid = Array.from({ length: height }, () =>
    Array.from({ length: width }, () => " "));

  /* Draw axes; body markers are drawn over them. */
  for (let col = 0; col < width; col++) grid[centerY][col] = "-";
  for (let row = 0; row < height; row++) grid[row][centerX] = "|";
  grid[centerY][centerX] = "+";

  const plotted = [];

  for (const object of objects) {
    const col = Math.round(
      centerX + (colsPerRow * object.positionAU.x) / auPerRow,
    );
    const row = Math.round(centerY - object.positionAU.y / auPerRow);

    if (row >= 0 && row < height && col >= 0 && col < width) {
      const existing = grid[row][col];
      grid[row][col]
        = existing === " " || existing === "-" || existing === "|" || existing === "+"
          ? object.marker
          : "@"; /* Two or more objects landed in the same cell. */
    }

    plotted.push(
      `${object.marker} ${object.name.padEnd(8)} `
      + `x=${object.positionAU.x.toFixed(2)} AU,\t`
      + `y=${object.positionAU.y.toFixed(2)} AU`,
    );
  }

  const symbolKey = [
    "Legend",
    "* Sun  M Mercury  V Venus  E Earth",
    "m Mars  J Jupiter  S Saturn",
    "U Uranus  N Neptune  P Pluto",
    "@ = multiple objects in one cell",
    "",
  ];

  const positionReadout = [
    "Projected coordinates (AU)",
    `Epoch: ${epochUTC} UTC`,
    ...(observer
      ? [
        `Observer: ${displayObserver.latitude}, ${displayObserver.longitude}, ${displayObserver.altitudeKm} km`,
      ]
      : []),
    ...plotted,
    "",
    `Scale: ${auPerRow.toFixed(2)} AU per row`,
    `Horizontal: ${colsPerRow.toFixed(2)} character columns per row`,
  ];

  const panelLines = [
    ...symbolKey,
    ...positionReadout,
  ];

  const formattedPanelLines = panelLines.flatMap(line => wrapPanelLine(line, panelWidth));

  const plotRows = [
    "Sun-centered ecliptic XY projection (AU; z component omitted)",
    ...grid.map(row => row.join("").replace(/\s+$/, "")),
  ].map(line => line.padEnd(width));

  const rowCount = Math.max(plotRows.length, formattedPanelLines.length);

  return Array.from({ length: rowCount }, (_, row) => {
    const plot = plotRows[row] ?? "".padEnd(width);
    const panel = formattedPanelLines[row] ?? "";
    return `${plot}    ${panel}`;
  }).join("\n");
}
