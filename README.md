# sanizar

_A brilliant vista for the solar system in terminal_

## Solar System ASCII Plotter

A Node.js command-line application that retrieves positions from the JPL
Horizons API and displays them as two-dimensional ASCII plots.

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
node main.mjs --solar-system
node main.mjs -ss
```

To plot a planet and its supported satellites:

```sh
npm run planet -- jupiter
```

Or invoke the CLI directly:

```sh
node main.mjs --planet jupiter
node main.mjs -p jupiter
```

Supported planet names are configured in `planetary-system-plot.mjs`.
Names are case-insensitive.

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
`main.mjs`. The default refresh interval is 10 minutes. Adjust `intervalMs`,
`width`, `panelWidth`, or `colsPerRow` there to change the updater or plot
layout. Note that `panelWidth` is passed to the renderers; check each
renderer’s implementation to confirm whether it uses that option to constrain
the panel.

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

## Lint

Run ESLint:

```sh
npm run lint
```

Apply automatic fixes where available:

```sh
npm run lint:fix
```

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


## Horizons service notes

The application depends on JPL Horizons being reachable. Requests can fail
temporarily, including with HTTP 503 responses. Satellite requests should be
kept sequential to avoid bursts of concurrent requests. If temporary failures
persist, consider adding retries with exponential backoff in the Horizons
request code.

## License

MIT

