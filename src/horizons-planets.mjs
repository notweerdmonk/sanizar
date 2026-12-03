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
 * @brief Retrieves JPL Horizons state vectors for solar-system bodies and
 * renders planetary-system object positions.
 *
 * @details Planetary vectors are fetched relative to Earth's center and
 * Mount Everest. Satellite vectors are fetched relative to their planet
 * centers. Position vectors can be rotated into ecliptic XY coordinates
 * for plotting.
 */

/** @brief JPL Horizons API endpoint used to retrieve ephemerides. */
const HORIZONS_API = process.env.HORIZONS_API_BASE_URL || "https://ssd.jpl.nasa.gov/api/horizons.api";

/** @brief Approximate J2000 obliquity, in radians. */
const OBLIQUITY_RAD = (23.4392911 * Math.PI) / 180;

/**
 * @brief Horizons identifiers for the major planets.
 * @details Earth is included as the geocentric origin; Pluto is fetched
 * separately by other code.
 */
const PLANETS = [
  { name: "Mercury", id: "199" },
  { name: "Venus", id: "299" },
  { name: "Earth", id: "399" },
  { name: "Mars", id: "499" },
  { name: "Jupiter", id: "599" },
  { name: "Saturn", id: "699" },
  { name: "Uranus", id: "799" },
  { name: "Neptune", id: "899" },
];

/**
 * @brief Approximate Mount Everest summit coordinates.
 * @details Longitude is east-positive, latitude is north-positive, and
 * altitude is in kilometers.
 */
export const EVEREST = {
  longitudeEastDeg: 86.9250,
  latitudeDeg: 27.9881,
  altitudeKm: 8.849,
};

/**
 * @brief Regular-expression pattern for a signed floating-point number.
 * @details Supports optional decimal fractions and scientific notation.
 */
const NUMBER = "[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[Ee][+-]?\\d+)?";

/**
 * @brief Projects a position vector onto ecliptic XY coordinates.
 * @details Rotates the vector around the X axis using the configured J2000
 * obliquity. The returned coordinates remain in kilometers; the Z component
 * is omitted.
 *
 * @param {{x: number, y: number, z: number}} vectorKm Position vector in
 * kilometers.
 * @returns {{x: number, y: number}} Ecliptic XY coordinates in kilometers.
 */
function toEclipticXYKm(vectorKm) {
  const cos = Math.cos(OBLIQUITY_RAD);
  const sin = Math.sin(OBLIQUITY_RAD);

  return {
    x: vectorKm.x,
    y: vectorKm.y * cos + vectorKm.z * sin,
  };
}

/**
 * @brief Converts a velocity vector to ecliptic coordinates.
 * @details Rotates the velocity vector around the X axis using the configured
 * J2000 obliquity and omits the Z component.
 *
 * @param {{x: number, y: number, z: number}} vectorKmPerSec Velocity in kilometers per second.
 * @returns {{x: number, y: number}} Ecliptic velocity components in kilometers per second.
 */
function toEclipticVelocity(vectorKmPerSec) {
  const cos = Math.cos(OBLIQUITY_RAD);
  const sin = Math.sin(OBLIQUITY_RAD);

  return {
    x: vectorKmPerSec.x,
    y: vectorKmPerSec.y * cos + vectorKmPerSec.z * sin,
  };
}

/**
 * @brief Formats an epoch for a Horizons calendar-time query.
 * @details Converts the input to a JavaScript `Date`, validates it, then
 * formats it as an ISO-like UTC calendar string without milliseconds or the
 * trailing `Z`.
 *
 * @param {Date|string|number} epoch Epoch accepted by the JavaScript `Date`
 * constructor.
 * @returns {string} UTC calendar time formatted for Horizons.
 * @throws {TypeError} If the input cannot be converted to a valid date.
 */
function formatHorizonsTime(epoch) {
  const date = epoch instanceof Date ? epoch : new Date(epoch);
  if (Number.isNaN(date.getTime())) {
    throw new TypeError("epoch must be a valid Date or date string");
  }

  /* Horizons interprets this calendar time as UTC. */
  return date.toISOString().replace("T", " ").replace(/\.\d{3}Z$/, "");
}

/**
 * @brief Parses position and velocity components from a Horizons response.
 * @details Reads the first state-vector row between the `$$SOE` and `$$EOE`
 * markers and extracts its X, Y, Z, VX, VY, and VZ fields.
 *
 * @param {string} result Horizons response text containing state-vector data.
 * @param {string} targetName Target name used in error messages.
 * @returns {{
 *   positionKm: {x: number, y: number, z: number},
 *   velocityKmPerSec: {x: number, y: number, z: number}
 * }} Parsed position in kilometers and velocity in kilometers per second.
 * @throws {Error} If the response has no vector row or required components
 * cannot be parsed.
 */
function parseStateVector(result, targetName) {
  const soe = result.indexOf("$$SOE");
  const eoe = result.indexOf("$$EOE");

  if (soe < 0 || eoe < 0 || eoe <= soe) {
    throw new Error(`No state-vector rows found for ${targetName}`);
  }

  const row = result.slice(soe + "$$SOE".length, eoe);

  const positionMatch = row.match(
    new RegExp(
      `\\bX\\s*=\\s*(${NUMBER})[\\s\\S]*?\\bY\\s*=\\s*(${NUMBER})[\\s\\S]*?\\bZ\\s*=\\s*(${NUMBER})`,
      "i",
    ),
  );

  const velocityMatch = row.match(
    new RegExp(
      `\\bVX\\s*=\\s*(${NUMBER})[\\s\\S]*?\\bVY\\s*=\\s*(${NUMBER})[\\s\\S]*?\\bVZ\\s*=\\s*(${NUMBER})`,
      "i",
    ),
  );

  if (!positionMatch || !velocityMatch) {
    throw new Error(`Could not parse Horizons state vector for ${targetName}`);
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
 * @brief Parses a full state vector (position and velocity) from a Horizons response.

/**
 * @brief Fetches a state vector from JPL Horizons.
 * @details Requests position and velocity components for a target relative to
 * the supplied center. When the center is `"coord@399"`, adds the geodetic
 * observer site coordinates to the request.
 *
 * @param {string} targetId Horizons target identifier.
 * @param {string} targetName Target name used in errors.
 * @param {string} center Horizons center identifier.
 * @param {string} epochText Calendar epoch string formatted for Horizons.
 * @param {Object} [observer] Observer geodetic coordinates used when the
 * center is `"coord@399"`; defaults to the Mount Everest reference.
 * @returns {Promise<{
 *   positionKm: {x: number, y: number, z: number},
 *   velocityKmPerSec: {x: number, y: number, z: number}
 * }>} Parsed state vector.
 * @throws {Error} If the HTTP request fails, Horizons reports an error, or
 * the response cannot be parsed.
 */
async function fetchVector(targetId, targetName, center, epochText, observer = EVEREST) {
  const params = new URLSearchParams({
    format: "json",
    COMMAND: `'${targetId}'`,
    MAKE_EPHEM: "'YES'",
    EPHEM_TYPE: "'VECTORS'",
    CENTER: `'${center}'`,
    TLIST: `'${epochText}'`,
    TLIST_TYPE: "'CAL'",
    VEC_TABLE: "'2'", /* x, y, z, vx, vy, vz */
    VEC_CORR: "'NONE'", /* geometric state, no light-time correction */
    OUT_UNITS: "'KM-S'",
    REF_PLANE: "'FRAME'", /* ICRF reference plane */
  });

  if (center === "coord@399") {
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
    throw new Error(`Horizons HTTP ${response.status} for ${targetName}`);
  }

  const payload = await response.json();

  if (payload.error) {
    throw new Error(`Horizons error for ${targetName}: ${payload.error}`);
  }
  if (typeof payload.result !== "string") {
    throw new Error(`Unexpected Horizons response for ${targetName}`);
  }

  return parseStateVector(payload.result, targetName);
}

/**
 * @brief Fetches geocentric and observer-centered vectors for the planets.
 * @details Uses the supplied epoch, or the current time by default. Earth is
 * represented as the zero vector relative to Earth's center and is not
 * queried as a site-centered planet location.
 *
 * @param {Object} [options={}] Fetch options.
 * @param {Date|string|number} [options.epoch=new Date()] Epoch for all
 * Horizons requests.
 * @param {Object} [options.observer] Observer geodetic coordinates used for
 * site-centered (`"coord@399"`) queries; defaults to the Mount Everest
 * reference.
 * @param {Object} [options.probe] Probe sink used to record fetched API
 * vector results.
 * @returns {Promise<{
 *   epochUTC: string,
 *   frame: string,
 *   units: {position: string, velocity: string},
 *   observer: Object,
 *   planets: Array<Object>
 * }>} Epoch, frame and unit metadata, observer coordinates, and planet
 * vector records.
 * @throws {TypeError} If the epoch is invalid.
 * @throws {Error} If a Horizons request fails or its response cannot be
 * parsed.
 */
export async function getPlanetVectors({ epoch = new Date(), observer = EVEREST, probe } = {}) {
  const epochUTC = formatHorizonsTime(epoch);
  const planets = [];

  for (const planet of PLANETS) {
    /*
     * Earth relative to Earth's center is the zero vector. A site-centered
     * vector for Earth is not useful as a planet location, so leave it null.
     */
    if (planet.id === "399") {
      planets.push({
        name: planet.name,
        id: planet.id,
        geocentric: {
          positionKm: { x: 0, y: 0, z: 0 },
          velocityKmPerSec: { x: 0, y: 0, z: 0 },
        },
        fromEverest: null,
      });
      continue;
    }

    const geocentric = await fetchVector(
      planet.id,
      planet.name,
      "500@399",
      epochUTC,
    );

    probe?.recordApi?.({
      epochUTC,
      observer,
      targetId: planet.id,
      name: planet.name,
      positionKm: geocentric.positionKm,
      velocityKmPerSec: geocentric.velocityKmPerSec,
    });

    const fromEverest = await fetchVector(
      planet.id,
      planet.name,
      "coord@399",
      epochUTC,
      observer,
    );

    probe?.recordApi?.({
      epochUTC,
      observer,
      targetId: planet.id,
      name: planet.name,
      positionKm: fromEverest.positionKm,
      velocityKmPerSec: fromEverest.velocityKmPerSec,
    });

    planets.push({
      name: planet.name,
      id: planet.id,
      geocentric,
      fromEverest,
    });
  }

  return {
    epochUTC,
    frame: "ICRF",
    units: {
      position: "km",
      velocity: "km/s",
    },
    observer,
    planets,
  };
}

/**
 * @brief Fetches a satellite state vector relative to its planet's center.
 * @details Requests a Horizons vector in ICRF coordinates, then returns the
 * parsed position and velocity. The result's position components are in
 * kilometers and velocity components are in kilometers per second, relative
 * to the parent planet's center.
 *
 * @param {{name: string, id: string}} moon Satellite metadata.
 * @param {{name: string, centerId: string}} planet Parent-planet metadata.
 * @param {string} epochUTC Calendar epoch string formatted for Horizons.
 * @returns {Promise<{
 *   positionKm: {x: number, y: number, z: number},
 *   velocityKmPerSec: {x: number, y: number, z: number}
 * }>} Satellite position and velocity, in kilometers and kilometers per
 * second, relative to the parent planet's center.
 * @throws {Error} If the HTTP request fails, Horizons reports an error, or
 * the response cannot be parsed.
 */
export async function fetchSatelliteVector(moon, planet, epochUTC) {
  const params = new URLSearchParams({
    format: "json",
    COMMAND: `'${moon.id}'`,
    MAKE_EPHEM: "'YES'",
    EPHEM_TYPE: "'VECTORS'",
    CENTER: `'500@${planet.centerId}'`,
    TLIST: `'${epochUTC}'`,
    TLIST_TYPE: "'CAL'",
    VEC_TABLE: "'2'",
    VEC_CORR: "'NONE'",
    OUT_UNITS: "'KM-S'",
    REF_PLANE: "'FRAME'",
    REF_SYSTEM: "'ICRF'",
  });

  const response = await fetch(`${HORIZONS_API}?${params}`);
  if (!response.ok) {
    throw new Error(`Horizons HTTP ${response.status} for ${moon.name}`);
  }

  const payload = await response.json();
  if (payload.error) {
    throw new Error(`Horizons error for ${moon.name}: ${payload.error}`);
  }
  if (typeof payload.result !== "string") {
    throw new Error(`Unexpected Horizons response for ${moon.name}`);
  }

  return parseStateVector(payload.result, moon.name);
}

/**
 * @brief Fetches and assembles the objects in a planetary system.
 * @details Fetches each listed satellite's position relative to the planet,
 * converts it to ecliptic XY coordinates, and adds the planet at the origin.
 * By default, satellite requests are sequential. Set `do_async` to `true` to
 * fetch them concurrently.
 *
 * @param {{name: string, centerId: string, moons: Array<Object>}} planet
 * Planet configuration, including its Horizons center ID and satellite list.
 * @param {string} epochUTC Calendar epoch string used for the Horizons
 * requests.
 * @param {boolean} [do_async=false] If `true`, fetch satellite vectors
 * concurrently; otherwise, fetch them one at a time.
 * @param {Object} [probe] Probe sink used to record fetched satellite API
 * results.
 * @param {Object} [observer] Observer coordinates associated with the design
 * satellite results, used for probe result identity keys.
 * @returns {Promise<{
 *   planet: Object,
 *   epochUTC: string,
 *   objects: Array<Object>
 * }>} Planetary-system data containing the planet and satellite positions.
 * @throws {Error} If any satellite request fails or its response cannot be
 * parsed.
 */
export async function fetchPlanetarySystem(planet, epochUTC, do_async = false, probe, observer) {
  let moons = [];

  if (do_async === true) {
    /* Query Horizons concurrently. */
    moons = await Promise.all(
      planet.moons.map(async (moon) => {
        const vector = await fetchSatelliteVector(moon, planet, epochUTC);
        const positionKm = toEclipticXYKm(vector.positionKm);
        const velocityKmPerSec = toEclipticVelocity(vector.velocityKmPerSec);

        probe?.recordApi?.({
          epochUTC,
          observer,
          targetId: moon.id,
          name: moon.name,
          positionKm,
          velocityKmPerSec,
        });

        return { ...moon, positionKm, velocityKmPerSec };
      }),
    );
  }
  else {
    /* Query Horizons one moon at a time. */
    for (const moon of planet.moons) {
      const vector = await fetchSatelliteVector(moon, planet, epochUTC);
      const positionKm = toEclipticXYKm(vector.positionKm);
      const velocityKmPerSec = toEclipticVelocity(vector.velocityKmPerSec);

      probe?.recordApi?.({
        epochUTC,
        observer,
        targetId: moon.id,
        name: moon.name,
        positionKm,
        velocityKmPerSec,
      });

      moons.push({ ...moon, positionKm, velocityKmPerSec });
    }
  }

  return {
    planet,
    epochUTC,
    objects: [
      { name: planet.name, marker: "P", positionKm: { x: 0, y: 0 } },
      ...moons,
    ],
  };
}
