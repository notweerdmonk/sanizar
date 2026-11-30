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

/** @brief JPL Horizons API endpoint used to retrieve ephemerides. */
const HORIZONS_API = "https://ssd.jpl.nasa.gov/api/horizons.api";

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
 * @brief Parses the first position vector from a Horizons response.
 * @details Extracts the X, Y, and Z values between the `$$SOE` and `$$EOE`
 * markers in the response text.
 *
 * @param {string} result Horizons response text containing an ephemeris result.
 * @param {string} name Object name, used in error messages.
 * @returns {{x: number, y: number, z: number}} The parsed position vector.
 * @throws {Error} If the response contains no vector row or the vector cannot
 * be parsed.
 */
function parseHorizonsVector(result, name) {
  const start = result.indexOf("$$SOE");
  const end = result.indexOf("$$EOE");

  if (start < 0 || end < 0 || end <= start) {
    throw new Error(`No vector row found for ${name}`);
  }

  const row = result.slice(start + "$$SOE".length, end);

  const number = "[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[Ee][+-]?\\d+)?";
  const match = row.match(
    new RegExp(
      `\\bX\\s*=\\s*(${number})[\\s\\S]*?\\bY\\s*=\\s*(${number})[\\s\\S]*?\\bZ\\s*=\\s*(${number})`,
      "i",
    ),
  );

  if (!match) {
    throw new Error(`Could not parse position vector for ${name}`);
  }

  return { x: Number(match[1]), y: Number(match[2]), z: Number(match[3]) };
}

/**
 * @brief Fetches an object's geocentric position vector from JPL Horizons.
 * @details Requests a vector relative to Earth's center at the specified
 * calendar epoch. The returned components are in kilometers.
 *
 * @param {string} targetId Horizons target identifier.
 * @param {string} name Object name, used in error messages.
 * @param {string} epochUTC Calendar epoch string passed to Horizons.
 * @returns {Promise<{x: number, y: number, z: number}>} The geocentric
 * position vector in kilometers.
 * @throws {Error} If the HTTP request fails, Horizons returns an error, or its
 * response cannot be parsed.
 */
async function fetchGeocentricPosition(targetId, name, epochUTC) {
  const params = new URLSearchParams({
    format: "json",
    COMMAND: `'${targetId}'`,
    MAKE_EPHEM: "'YES'",
    EPHEM_TYPE: "'VECTORS'",
    CENTER: "'500@399'",
    TLIST: `'${epochUTC}'`,
    TLIST_TYPE: "'CAL'",
    VEC_TABLE: "'2'",
    VEC_CORR: "'NONE'",
    OUT_UNITS: "'KM-S'",
    REF_PLANE: "'FRAME'",
  });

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

  return parseHorizonsVector(payload.result, name);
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
 * @param {number} [options.panelWidth=58] Intended width of the information
 * panel.
 * @param {number} [options.colsPerRow=2] Horizontal character columns per
 * vertical plot row, used for aspect-ratio correction.
 * @returns {Promise<string>} The formatted ASCII plot and information panel.
 * @throws {TypeError} If `horizonsData` does not have the expected shape.
 * @throws {RangeError} If the plot dimensions or aspect-ratio setting are
 * invalid.
 * @throws {Error} If required planet positions are missing or a Horizons
 * request fails.
 */
export async function renderSolarSystemAscii(
  horizonsData,
  {
    width = 91,
    height = 46,
    panelWidth = 58,
    colsPerRow = 2,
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

  const epochUTC = horizonsData.epochUTC;

  /* Horizons target IDs: Sun 10, Pluto 999. */
  const [sunGeo, plutoGeo] = await Promise.all([
    fetchGeocentricPosition("10", "Sun", epochUTC),
    fetchGeocentricPosition("999", "Pluto", epochUTC),
  ]);

  const objects = [];

  for (const planet of horizonsData.planets) {
    if (planet.name === "Earth") {
      /* Earth relative to Earth's center is the zero vector. */
      objects.push({
        name: "Earth",
        marker: MARKERS.Earth,
        positionAU: toEclipticXY({
          x: -sunGeo.x,
          y: -sunGeo.y,
          z: -sunGeo.z,
        }),
      });
      continue;
    }

    const planetGeo = planet.geocentric?.positionKm;
    if (!planetGeo) {
      throw new Error(`Missing geocentric position for ${planet.name}`);
    }

    /* r(planet from Sun) = r(planet from Earth) - r(Sun from Earth) */
    objects.push({
      name: planet.name,
      marker: MARKERS[planet.name] ?? "?",
      positionAU: toEclipticXY(subtract(planetGeo, sunGeo)),
    });
  }

  const plutoHeliocentric = subtract(plutoGeo, sunGeo);
  objects.push({
    name: "Pluto",
    marker: MARKERS.Pluto,
    positionAU: toEclipticXY(plutoHeliocentric),
  });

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
    ...plotted,
    "",
    `Scale: ${auPerRow.toFixed(2)} AU per row`,
    `Horizontal: ${colsPerRow.toFixed(2)} character columns per row`,
  ];

  const panelLines = [
    ...symbolKey,
    ...positionReadout,
  ];

  const plotRows = [
    "Sun-centered ecliptic XY projection (AU; z component omitted)",
    ...grid.map(row => row.join("").replace(/\s+$/, "")),
  ].map(line => line.padEnd(width));

  const rowCount = Math.max(plotRows.length, panelLines.length);

  return Array.from({ length: rowCount }, (_, row) => {
    const plot = plotRows[row] ?? "".padEnd(width);
    const panel = panelLines[row] ?? "";
    return `${plot}    ${panel}`;
  }).join("\n");
}
