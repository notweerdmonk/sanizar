/**
 * @file validate.mjs
 * @brief Design and plot validation over probe datasets.
 *
 * Provides comparison helpers used by the testing phase to verify:
 * 1. Design correctness: tracked / calculated state versus Horizons API results.
 * 2. Plot correctness: plotted coordinates versus a reference (design-check) dataset.
 */

const POSITION_EPSILON_KM = 1e-6;
const VELOCITY_EPSILON_KM_S = 1e-9;

/**
 * @brief Builds a stable observer key used in probe result identity.
 * @param {Object} observer Observer geodetic coordinates (or equivalent
 * shape with `latitude`, `longitude`, and `altitudeKm` fields).
 * @returns {string} A deterministic string identifying the observer.
 */
function observerKey(observer) {
  const latitude = observer?.latitude ?? observer?.latitudeDeg ?? 0;
  const longitude = observer?.longitude ?? observer?.longitudeEastDeg ?? 0;
  const altitudeKm = observer?.altitudeKm ?? 0;
  return `${latitude.toFixed(4)}|${longitude.toFixed(4)}|${altitudeKm.toFixed(4)}`;
}

/**
 * @brief Compares two position vectors for equality within epsilon.
 * @param {Object} a First position vector ({x, y, z}).
 * @param {Object} b Second position vector ({x, y, z}).
 * @returns {boolean} True when all components are within epsilon.
 */
function positionsMatch(a, b) {
  return (
    Math.abs((a?.x ?? 0) - (b?.x ?? 0)) <= POSITION_EPSILON_KM
    && Math.abs((a?.y ?? 0) - (b?.y ?? 0)) <= POSITION_EPSILON_KM
    && Math.abs((a?.z ?? 0) - (b?.z ?? 0)) <= POSITION_EPSILON_KM
  );
}

/**
 * @brief Compares two velocity vectors for equality within epsilon.
 * @param {Object} a First velocity vector ({x, y, z}).
 * @param {Object} b Second velocity vector ({x, y, z}).
 * @returns {boolean} True when all components are within epsilon.
 */
function velocitiesMatch(a, b) {
  return (
    Math.abs((a?.x ?? 0) - (b?.x ?? 0)) <= VELOCITY_EPSILON_KM_S
    && Math.abs((a?.y ?? 0) - (b?.y ?? 0)) <= VELOCITY_EPSILON_KM_S
    && Math.abs((a?.z ?? 0) - (b?.z ?? 0)) <= VELOCITY_EPSILON_KM_S
  );
}

/**
 * @brief Validates design: compares tracked state against Horizons API results.
 * @details Pairs tracking results with API results by observer, epoch, and
 * target, then compares position and velocity components within epsilon.
 * @param {Array<Object>} apiResults Horizons API probe results.
 * @param {Array<Object>} trackingResults Tracked / calculated state probe results.
 * @returns {{valid: boolean, checks: Array<Object>}} Validation outcome and
 * per-target checks.
 */
export function validateDesignAgainstApi(apiResults, trackingResults) {
  const apiIndex = new Map();
  for (const result of apiResults ?? []) {
    apiIndex.set(
      `${observerKey(result.observer)}|${result.epochUTC}|${result.targetId}`,
      result,
    );
  }

  const checks = [];
  let valid = true;

  for (const tracking of trackingResults ?? []) {
    const api = apiIndex.get(
      `${observerKey(tracking.observer)}|${tracking.epochUTC}|${tracking.targetId}`,
    );
    if (!api) {
      checks.push({
        epochUTC: tracking.epochUTC,
        targetId: tracking.targetId,
        ok: false,
        reason: "missing-api-result",
      });
      valid = false;
      continue;
    }

    const positionOk = positionsMatch(tracking.positionKm, api.positionKm);
    const velocityOk = velocitiesMatch(
      tracking.velocityKmPerSec,
      api.velocityKmPerSec,
    );
    checks.push({
      epochUTC: tracking.epochUTC,
      targetId: tracking.targetId,
      positionOk,
      velocityOk,
    });

    if (!positionOk || !velocityOk) {
      valid = false;
    }
  }

  return { valid, checks };
}

/**
 * @brief Validates plot: compares plotted coordinates against a reference dataset.
 * @param {Array<Object>} plottedCoordinates Plotted-coordinate probe results.
 * @param {Array<Object>} referenceCoordinates Reference coordinate dataset
 * (design-check or tracking results).
 * @returns {{valid: boolean, checks: Array<Object>}} Validation outcome and
 * per-target checks. Results are paired by observer, epoch, and target name.
 */
export function validatePlot(plottedCoordinates, referenceCoordinates) {
  const referenceIndex = new Map();
  for (const reference of referenceCoordinates ?? []) {
    referenceIndex.set(
      `${observerKey(reference.observer)}|${reference.epochUTC}|${reference.name}`,
      reference,
    );
  }

  const checks = [];
  let valid = true;

  for (const plotted of plottedCoordinates ?? []) {
    const reference = referenceIndex.get(
      `${observerKey(plotted.observer)}|${plotted.epochUTC}|${plotted.name}`,
    );
    if (!reference) {
      checks.push({
        epochUTC: plotted.epochUTC,
        name: plotted.name,
        ok: false,
        reason: "missing-reference",
      });
      valid = false;
      continue;
    }

    const positionOk = positionsMatch(plotted.positionKm, reference.positionKm);
    checks.push({
      epochUTC: plotted.epochUTC,
      name: plotted.name,
      positionOk,
    });

    if (!positionOk) {
      valid = false;
    }
  }

  return { valid, checks };
}
