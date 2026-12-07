# sanizar

_**A [brilliant vista](https://sanizar.onrender.com) for the solar system in terminal**_

A Node.js application that retrieves positions from the JPL Horizons API and
displays them as two-dimensional ASCII plots in the terminal, plus a
single-page web app that renders the same scenes in the browser.

## Requirements

- Node.js 22 or newer
- npm

## Install

Clone or copy the project, change into its directory, and install the
development dependencies:

```sh
npm install
```

## Run

With no arguments, start the solar-system plot:

```sh
npm start
```

The solar-system mode can also be selected explicitly:

```sh
npm run solar
node src/main.mjs --solar-system
node src/main.mjs -ss
```

To plot a planet and its supported satellites:

```sh
npm run planet -- jupiter
```

Or invoke the CLI directly:

```sh
node src/main.mjs --planet jupiter
node src/main.mjs -p jupiter
```

Supported planet names are configured in `planetary-system-plot.mjs`.
Names are case-insensitive.

## npm commands

| Script | Description |
| --- | --- |
| `npm start` | Start the solar-system plot (default mode). |
| `npm run solar` | Start the solar-system plot explicitly (`--solar-system` / `-ss`). |
| `npm run planet -- <name>` | Plot a planet and its supported satellites (`--planet <name>` / `-p <name>`). |
| `npm run serve` | Start the web app (SPA + `GET /api/plot`) at <http://localhost:3000/>. |
| `npm test` | Run the automated API smoke test (self-contained; spawns the mock server and `src/server.mjs`). |
| `npm run lint` | Run ESLint. |
| `npm run lint:fix` | Run ESLint with automatic fixes. |
| `npm run check-tty` | Print whether stdout is a TTY. |

## Web app (SPA)

After the terminal implementation, the project also ships a single-page web
application that renders the same Horizons-based scenes in the browser:

- `public/index.html` — SPA landing page (mode selector, planet selector,
  vantage/observer input, ASCII/Plot toggle, Load plot, Download SVG, zoom controls
  (hover "+" / "−" buttons along the right edge of the plot viewport, a "Reset view"
  button alongside them in the zoom-controls overlay, mouse wheel zoom,
  drag-to-pan), auto-refresh).
- `src/server.mjs` — Node HTTP server exposing `GET /api/plot?...` and serving
  the SPA at `/`.

Start the web app:

```sh
npm run serve
# equivalent to
node ./src/server.mjs
```

Then open <http://localhost:3000/>.

The SPA provides: mode and planet selectors, vantage/observer input (place
name or `latitude,longitude,altitude`), an ASCII/Plot toggle, Load plot,
Download SVG, auto-refresh, and plot zoom (mouse wheel, `+` / `−` buttons,
Reset view, drag-to-pan with clamped pan). The backend endpoint is
`GET /api/plot?mode=solar|planet&render=ascii|plot&vantage=...&observer=...`.

The web app accepts a single **vantage / observer** input: a place name (e.g.,
`Mount Everest`) or explicit observer coordinates (e.g., `27.9881,86.925,8.849`);
explicit coordinates take precedence when parsed as a coordinate triple. The
**ASCII / Plot** toggle selects the rendering returned by the backend
(`render=ascii` → ASCII `<pre>`; `render=plot` → SVG).

The **Download** button exports the current plot:

- **Plot (SVG) mode:** downloads the rendered SVG (serialized from the live SVG
  plot view) as `sanizar-solar-system-plot.svg` or
  `sanizar-planet-<planet>-plot.svg`.
- **ASCII mode:** converts the ASCII plot text into an SVG document on the fly
  (text elements only — no image paths; monospace; computed viewBox; header lines
  for title, epoch, vantage/observer, and units precede the ASCII body; whitespace
  is preserved via `xml:space="preserve"` and non-breaking spaces so the art's
  alignment is retained) and downloads it as `sanizar-solar-system-ascii.svg` or
  `sanizar-planet-<planet>-ascii.svg` (planet name lowercased, spaces → hyphens).
Both downloaded SVG documents (the plot SVG and the ASCII SVG) include a black
background rectangle (a `<rect>` sized from the SVG viewBox, `fill="#000000"`),
so they render with a black background in any viewer.

Plot (SVG) mode supports zoom: scroll to zoom (plot-centered), drag to pan, hover the
plot viewport to reveal "+" / "−" / "Reset view" buttons (zoom in/out in quanta of
×1.25 / ÷1.25). All three buttons appear on the right side of the plot viewport.
**Reset view** resets the zoom and re-centers the plot (fitted view). Zoom is retained across auto-refresh redraws
and window resizes.
Switching to a different plot (e.g., the solar system ↔ a planetary system) resets the
zoom to that plot's fitted view.
Plot content bounds are computed in screen space (the coordinate space of the zoom
transform), so planetary-system plots (large data ranges) render immediately at the
fitted view without requiring a zoom interaction.
Zooming (scroll, `+` / `−` buttons) keeps the plot centered on its content
center when the plot has not been panned. After panning (drag), the panned
position is maintained through zooms. The pan is clamped so at least 48px of
the plot stays visible on each side (applied while panning and after each
zoom).
Zoom-out never shrinks the plot below the fitted view (the zoom-out
candidate is floored at the fitted scale, `FIT_SCALE` = 1), and a zoom
interaction that does not change the scale is a no-op (the current
pan/zoom offset is preserved). Zoom-in magnifies the plot (content may
overflow the viewport; drag to pan). The zoom scale stays within
[1, 10] (`+`/`-` buttons step ×1.25 / ÷1.25; the mouse wheel zooms
continuously).

See [Tests](#tests) for the automated API smoke test and the mock
Horizons/Nominatim server.

## Vantage point

The plot vantage point is configurable. The default vantage is the Mount
Everest reference site. Two explicit selection mechanisms are supported:

- **Place name** via the Nominatim (OpenStreetMap) geocoding service:

  ```sh
  node src/main.mjs --vantage "Mount Everest"
  # equivalent to
  node src/main.mjs -v "Mount Everest"
  ```

- **Explicit geodetic observer coordinates** as `latitude,longitude,altitude`
  (east-positive longitude, altitude in kilometers):

  ```sh
  node src/main.mjs --observer 27.9881,86.925,8.849
  # equivalent to
  node src/main.mjs -o 27.9881,86.925,8.849
  ```

When neither flag is supplied, the CLI prompts the user for a vantage point
(place name or `latitude,longitude,altitude`) before fetching ephemeris data;
an empty answer falls back to the Mount Everest reference.

Plots are resolved topocentric (observer-relative) whenever an observer is
configured, so the rendered positions reflect the selected vantage point.

Press **Ctrl+C** to stop the updater.

## Plot modes

- **Solar-system mode** displays a Sun-centered ecliptic XY projection in AU.
  It uses Earth-centered and Mount Everest site-specific position data by
  default, or observer-relative (topocentric) position data when a vantage
  point is configured via `--vantage` or `--observer`.
- **Planetary-system mode** displays a planet-centered ecliptic XY projection
  in kilometers, with the planet at the origin and supported satellites
  plotted around it. When a vantage point is configured, the plot metadata
  records the observer alongside the projected coordinates; coordinates render
  via the same normalized observer shape used by the solar-system plot.
- Both modes show a legend and coordinate readout beside the plot. Objects
  sharing a grid cell are represented by `@`.

The refresh interval and rendering dimensions are currently configured in
`src/main.mjs`. The default refresh interval is 3 hours. Adjust
`intervalMs`, `width`, `panelWidth`, or `colsPerRow` there to change the
updater or plot layout. Note that `panelWidth` is passed to the renderers;
check each renderer’s implementation to confirm whether it uses that option
to constrain the panel.

## Project files

- `src/horizons-planets.mjs` — requests ephemeris data from JPL Horizons;
  supports configurable observer coordinates for site-centered queries.
- `src/geocoding.mjs` — Nominatim geocoding helpers for vantage-point
  resolution (`checkHealth`, `searchPlace`, `reverseGeocode`, `resolveVantage`).
- `src/solar-system-plot.mjs` — renders the solar-system plot; supports
  topocentric (observer-relative) scenes.
- `src/planetary-system-plot.mjs` — defines supported planets and satellites,
  and renders planetary-system plots.
- `src/plot-updater.mjs` — starts, refreshes, and stops the plot updaters;
  forwards observer coordinates into fetch and render cycles.
- `src/main.mjs` — command-line entry point and mode selection; resolves the
  vantage point (`--vantage` / `--observer`) and prompts when none is given.
- `src/server.mjs` — Node HTTP server: `GET /api/plot?mode=solar|planet&render=ascii|plot&vantage=...&observer=...`, serves `public/index.html`.
- `public/index.html` — SPA landing page (mode/planet/vantage controls, ASCII/Plot toggle, Load plot, SVG download, auto-refresh).

## Lint

Run ESLint:

```sh
npm run lint
```

Apply automatic fixes where available:

```sh
npm run lint:fix
```

## Tests

Run the automated API smoke test (spawns the mock Horizons/Nominatim server
and `src/server.mjs`, asserts the endpoints, then tears both down):

```sh
npm test
```

The test uses the built-in `node:test` runner and requires no `.env`; it
points the app at the mock via `HORIZONS_API_BASE_URL` / `NOMINATIM_BASE_URL`.

Test files:

- `tests/api.test.mjs` — self-contained API smoke test (`GET /` with zoom
  controls, `/api/plot` solar/planet/ascii 200, bogus mode 400, download
  markup checks).
- `tests/mock_horizons_server.mjs` — mock Horizons + Nominatim server
  (port override via `MOCK_PORT`, default 4545).
- `tests/nominatim_cli.mjs` — manual Nominatim CLI probe.

For manual/offline runs, copy `.env.example` to `.env` and point
`HORIZONS_API_BASE_URL` / `NOMINATIM_BASE_URL` at the mock (e.g.,
`http://localhost:4545`); the committed `.env.example` already uses the mock
URLs.

## End-to-end tests

Run the Playwright E2E suite (starts the mock server and `src/server.mjs`
automatically, then drives the SPA in a headless browser):

```sh
npm run test:e2e
```

The suite covers initial load, solar/planet plots, ASCII/Plot rendering,
vantage/observer input, SVG downloads, zoom/pan, and the error path. Use
`npm run test:all` to run the API smoke test and the E2E suite.

## Continuous integration

GitHub Actions (`.github/workflows/ci.yml`) runs `npm run lint` and `npm test`
in parallel on every push to `master` (Node 22, `npm ci`).

## Screenshots

### Solar system

```console
Sun-centered ecliptic XY projection (AU; z component omitted)                                                               Legend
                                                            |                                                               * Sun  M Mercury  V Venus  E Earth
                                                            |                                                               m Mars  J Jupiter  S Saturn
                                                            |                                                               U Uranus  N Neptune  P Pluto
                                                            |                                                               @ = multiple objects in one cell
                                                            |                                                               Projected coordinates (AU)
                                                            |                                                               Epoch: 2026-11-30 11:13:07 UTC
                                                            |                                                               M Mercury  x=-0.39 AU,	y=-0.02 AU
                                                            |                                                               V Venus    x=-0.00 AU,	y=0.72 AU
                                                            |                                                               E Earth    x=0.37 AU,	y=0.91 AU
                                                            |                                                               m Mars     x=-0.67 AU,	y=1.48 AU
                                                            |             U                                                 J Jupiter  x=-3.83 AU,	y=3.70 AU
                                                            |                                                               S Saturn   x=9.17 AU,	y=2.10 AU
                                                            |                                                               U Uranus   x=8.72 AU,	y=17.37 AU
                                                            |                                                               N Neptune  x=29.83 AU,	y=1.57 AU
                                                            |                                                               P Pluto    x=20.13 AU,	y=-29.31 AU
                                                            |
                                                            |                                                               Scale: 1.33 AU per row
                                                            |                                                               Horizontal: 2.20 character columns per row
                                                            |
                                                            |
                                                      J     |
                                                            |              S
                                                           mVE                                               N
-----------------------------------------------------------M+-----------------------------------------------------------
                                                            |
                                                            |
                                                            |
                                                            |
                                                            |
                                                            |
                                                            |
                                                            |
                                                            |
                                                            |
                                                            |
                                                            |
                                                            |
                                                            |
                                                            |
                                                            |
                                                            |
                                                            |
                                                            |
                                                            |
                                                            |
                                                            |                                P

```

### Solar system (plot)

![Solar system](./static/sanizar-solar-system-plot.svg "Solar system (plot)")

### Planetary system - Saturn

```console
Saturn-centered ecliptic XY projection (km; z omitted)                                                                      Planetary system: Saturn
                                                            |                                                               Legend: P = planet; @ = shared grid cell
                                                            |                                                               M = Mimas
                                                            |                                                               E = Enceladus
                                                            |                                                               T = Tethys
                                                            |                                                               D = Dione
                                                            |                                                               R = Rhea
                                                            |                                                               A = Titan
                                                            |                                                               I = Iapetus
                                                            |
                                                            |                                                               Projected ecliptic coordinates (km)
                                                            |                                                               Epoch: 2026-11-30 11:11:31 UTC
                                                            |                                                               P Saturn     x=0 km,	y=0 km
                                                            |                                                               M Mimas      x=20154 km,	y=158195 km
                                                            |                                                               E Enceladus  x=175584 km,	y=-148129 km
                                                            |                                                               T Tethys     x=293002 km,	y=-30760 km
                                                            |                                                               D Dione      x=-372168 km,	y=61844 km
                                                            |                                                               R Rhea       x=-522323 km,	y=73663 km
                                                            |                                                               A Titan      x=717491 km,	y=-876824 km
                                                            |                                                               I Iapetus    x=-3568623 km,	y=-270771 km
                                                            |
                                                            |                                                               Scale: 133067 km per row
                                                            |                                                               Horizontal: 2.20 character columns per row
                                                   R        M
------------------------------------------------------D-----P----T------------------------------------------------------
                                                            |  E
 I                                                          |
                                                            |
                                                            |
                                                            |
                                                            |
                                                            |           A
                                                            |
                                                            |
                                                            |
                                                            |
                                                            |
                                                            |
                                                            |
                                                            |
                                                            |
                                                            |
                                                            |
                                                            |
                                                            |
                                                            |
                                                            |

```

### Planetary system - Jupiter (plot)

![Planetary system - Jupiter](./static/sanizar-planet-jupiter-plot.svg "Planetary system - Jupiter (plot)")


## Horizons service notes

The application depends on JPL Horizons being reachable.

> [!NOTE]
> Requests can fail temporarily, including with HTTP 503 responses. Satellite
> requests should be kept sequential to avoid bursts of concurrent asynchronous
> requests. If temporary failures persist, consider adding retries with backoffs
> in the Horizons request code.

## License

MIT

