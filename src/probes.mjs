/**
 * @file probes.mjs
 * @brief Probe recorders for design verification and implementation validation.
 *
 * Collects the three canonical datasets used to validate the terminal plot:
 * - API results: raw Horizons vector fetches (position + velocity).
 * - Tracking results: tracked / computed ephemeris state handed to the plot.
 * - Plotted coordinates: coordinates recorded from rendered plots.
 */

/**
 * @brief Creates a probe recorder with three typed result collections.
 * @returns {{
 *   apiResults: Array<Object>,
 *   trackingResults: Array<Object>,
 *   plottedCoordinates: Array<Object>,
 *   recordApi: (result: Object) => void,
 *   recordTracking: (result: Object) => void,
 *   recordPlotted: (result: Object) => void,
 * }} A probe sink exposing per-dataset recorders.
 */
export function createProbeRecorder() {
  const apiResults = [];
  const trackingResults = [];
  const plottedCoordinates = [];

  return {
    apiResults,
    trackingResults,
    plottedCoordinates,
    recordApi: result => apiResults.push(result),
    recordTracking: result => trackingResults.push(result),
    recordPlotted: result => plottedCoordinates.push(result),
  };
}
