/**
 * @file geocoding.mjs
 * @brief Nominatim (OpenStreetMap) geocoding helpers for vantage-point resolution.
 */

/** @brief Nominatim API base URL. */
const BASE_URL = process.env.NOMINATIM_BASE_URL || "https://nominatim.openstreetmap.org";

/** @brief User-Agent identifying this application to the geocoding service. */
const HEADERS = {
  "User-Agent": "sanizar-geocoder/1.0 (wrdmnk@gmail.com)",
};

/**
 * @brief Minimum delay between geocoding requests, in milliseconds.
 * @details Nominatim public usage policy allows roughly one request per second.
 */
const RATE_LIMIT_MS = 1000;

/**
 * @brief Pauses execution for the supplied duration.
 * @param {number} ms Milliseconds to wait.
 * @returns {Promise<void>} Resolves once the delay has elapsed.
 */
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

/**
 * @brief Performs a health check against the Nominatim service.
 * @returns {Promise<Object>} Health status payload from Nominatim.
 * @throws {Error} If the health check request fails or reports failure.
 */
export async function checkHealth() {
  const response = await fetch(`${BASE_URL}/status?format=json`, { headers: HEADERS });
  if (!response.ok) {
    throw new Error(`Nominatim health check failed with HTTP ${response.status}`);
  }

  const data = await response.json();
  if (data.status !== 0) {
    throw new Error(`Nominatim health check failed: ${data.message ?? "unknown error"}`);
  }

  return data;
}

/**
 * @brief Searches Nominatim for places matching a free-text query.
 * @param {string} query Free-text place query (e.g., "Mount Everest").
 * @param {number} [limit=1] Maximum number of results to return.
 * @returns {Promise<Array<Object>>} Matching place results.
 * @throws {Error} If the search request fails.
 */
export async function searchPlace(query, limit = 1) {
  const params = new URLSearchParams({
    q: query,
    format: "jsonv2",
    limit: String(limit),
  });
  const response = await fetch(`${BASE_URL}/search?${params}`, { headers: HEADERS });
  if (!response.ok) {
    throw new Error(`Nominatim search failed with HTTP ${response.status}`);
  }

  return response.json();
}

/**
 * @brief Reverse-geocodes a latitude/longitude pair to a place.
 * @param {number} lat Latitude in decimal degrees.
 * @param {number} lon Longitude in decimal degrees.
 * @param {number} [zoom=18] Nominatim zoom level between 0 and 18.
 * @returns {Promise<Array<Object>>} Matching place results; empty when none resolve.
 * @throws {Error} If the reverse-geocode request fails.
 */
export async function reverseGeocode(lat, lon, zoom = 18) {
  const params = new URLSearchParams({
    lat: String(lat),
    lon: String(lon),
    zoom: String(zoom),
    format: "jsonv2",
  });
  const response = await fetch(`${BASE_URL}/reverse?${params}`, { headers: HEADERS });
  if (!response.ok) {
    throw new Error(`Nominatim reverse geocode failed with HTTP ${response.status}`);
  }

  const data = await response.json();
  return data.error ? [] : [data];
}

/**
 * @brief Resolves a place name to geographic coordinates.
 * @param {string} query Place-name query (e.g., "Mount Everest").
 * @param {number} [limit=1] Maximum number of search results to consider.
 * @returns {Promise<Object|null>} Resolved observer coordinates, or null when unresolved.
 */
export async function resolveVantage(query, limit = 1) {
  await sleep(RATE_LIMIT_MS);
  const results = await searchPlace(query, limit);
  const place = Array.isArray(results) ? results[0] : undefined;
  if (!place) {
    return null;
  }

  const latitude = Number(place.lat);
  const longitude = Number(place.lon);
  const rawAltitudeM = Number(place.height ?? place.elevation ?? 0);
  const altitudeKm = Number.isFinite(rawAltitudeM) && rawAltitudeM > 0 ? rawAltitudeM / 1000 : 0;

  return { latitude, longitude, altitudeKm };
}
