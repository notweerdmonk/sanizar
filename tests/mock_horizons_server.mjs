/**
 * @file mock_horizons_server.mjs
 * @brief Dummy Node.js HTTP server mocking the Horizons and Nominatim APIs.
 * @details Listens on port 4545 and answers:
 * - Horizons state-vector queries with a JSON payload containing a
 *   `result` string between `$$SOE` and `$$EOE` markers.
 * - Nominatim-style health, search, reverse, and lookup endpoints.
 */

import { createServer } from "node:http";

/** @brief Mock server port. */
const PORT = Number(process.env.MOCK_PORT || 4545);

/** @brief Mock Mount Everest summit coordinates, in kilometers. */
const EVEREST = {
  latitude: 27.9881,
  longitude: 86.925,
  altitudeKm: 8.849,
};

/**
 * @brief Builds a mock Horizons state-vector `result` string.
 * @details The sanizer client parses the first state-vector row between the
 * `$$SOE` and `$$EOE` markers for X, Y, Z, VX, VY, and VZ components.
 * @param {string} targetId Horizons target identifier.
 * @returns {string} Horizons text-format state vector.
 */
function horizonsResult(targetId) {
  const positionKm = { x: 123456.7, y: -234567.8, z: 12345.6 };
  const velocityKmPerSec = { x: 0.02, y: -0.01, z: 0.005 };

  return [
    `Mock Horizons state vector for ${targetId}.`,
    "",
    "$$SOE",
    `  X = ${positionKm.x}`,
    `  Y = ${positionKm.y}`,
    `  Z = ${positionKm.z}`,
    `  VX = ${velocityKmPerSec.x}`,
    `  VY = ${velocityKmPerSec.y}`,
    `  VZ = ${velocityKmPerSec.z}`,
    "$$EOE",
  ].join("\n");
}

/**
 * @brief Builds a mock Horizons JSON API response.
 * @returns {Object} Horizons JSON payload with a text `result` string.
 */
function horizonsResponse() {
  return {
    error: null,
    result: horizonsResult("MOCK"),
  };
}

/**
 * @brief Builds a mock Nominatim place result for Mount Everest.
 * @returns {Object} Nominatim place object.
 */
function everestPlace() {
  return {
    place_id: 129985,
    licence: "Data © OpenStreetMap contributors, ODbL 1.0.",
    osm_type: "planet",
    osm_id: 129985,
    lat: String(EVEREST.latitude),
    lon: String(EVEREST.longitude),
    display_name: "Mount Everest, Nepal",
    class: "place",
    type: "mountain",
    place_rank: 30,
    boundingbox: ["27.9833", "28.0000", "86.9000", "87.0000"],
    addresstype: "mountain",
    height: 8849,
    elevation: 8849,
  };
}

/**
 * @brief Handles an incoming mock server request.
 * @param {Object} req Incoming HTTP request.
 * @param {Object} res Incoming HTTP response.
 * @returns {void}
 */
const server = createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");

  if (url.pathname === "/status") {
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({
      status: 0,
      ok: true,
      service: "Nominatim",
      version: "0.0.0-mock",
      timestamp: new Date().toISOString(),
    }));
    return;
  }

  if (url.pathname === "/search" || url.pathname === "/lookup") {
    const query = (url.searchParams.get("q") || url.searchParams.get("query") || "").toLowerCase();
    const results = query.includes("everest") || query.includes("mount")
      ? [everestPlace()]
      : [];

    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(results));
    return;
  }

  if (url.pathname === "/reverse") {
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(everestPlace()));
    return;
  }

  res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(horizonsResponse()));
});

server.listen(PORT, () => {
  console.log(`Mock Horizons/Nominatim server listening on http://localhost:${PORT}`);
});
