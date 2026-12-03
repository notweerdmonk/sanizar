import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  EVEREST,
  fetchPlanetarySystem,
  getPlanetVectors,
} from "./horizons-planets.mjs";

import { getSolarSystemScene, renderSolarSystemAscii } from "./solar-system-plot.mjs";

import { renderPlanetarySystem, resolvePlanet } from "./planetary-system-plot.mjs";

import { resolveVantage } from "./geocoding.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || 3000);

const PLOT_RENDER_OPTIONS = {
  width: 120,
  height: 35,
  panelWidth: 64,
  colsPerRow: 2.2,
};

function sendJson(res, status, data) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(data));
}

function currentHorizonsEpoch() {
  return new Date().toISOString().replace("T", " ").replace(/\.\d{3}Z$/, "");
}

function parseObserverCoordinates(input) {
  const parts = String(input).split(",").map(part => Number(part.trim()));
  const latitude = parts[0];
  const longitude = parts[1];
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    throw new Error("observer requires latitude,longitude,altitude");
  }
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
    throw new Error("observer latitude must be within [-90, 90] and longitude within [-180, 180]");
  }
  const altitudeKm = Number(parts[2]);
  if (!Number.isFinite(altitudeKm) || altitudeKm < 0) {
    throw new Error("observer altitude must be a non-negative finite number");
  }
  return { latitude, longitude, altitudeKm };
}

async function resolveObserver(searchParams) {
  const observerParam = searchParams.get("observer");
  if (observerParam !== null) {
    return parseObserverCoordinates(observerParam);
  }

  const vantageParam = searchParams.get("vantage");
  if (vantageParam !== null) {
    const query = vantageParam.trim();
    if (query.includes(",")) {
      return parseObserverCoordinates(query);
    }

    const resolved = await resolveVantage(query);
    if (!resolved) {
      throw new Error(`No vantage point found for "${query}"`);
    }
    return resolved;
  }

  return { ...EVEREST };
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (url.pathname === "/api/plot") {
    const mode = url.searchParams.get("mode") || "solar";
    const render = url.searchParams.get("render") || "plot";

    if (mode !== "solar" && mode !== "planet") {
      sendJson(res, 400, { error: "mode must be solar or planet" });
      return;
    }

    if (render !== "ascii" && render !== "plot") {
      sendJson(res, 400, { error: "render must be ascii or plot" });
      return;
    }

    let observer;
    try {
      observer = await resolveObserver(url.searchParams);
    }
    catch (error) {
      sendJson(res, 400, { error: error.message || "Invalid observer" });
      return;
    }

    try {
      if (mode === "solar") {
        const ephemeris = await getPlanetVectors({ observer });
        const scene = await getSolarSystemScene(ephemeris, observer);

        const text = await renderSolarSystemAscii(ephemeris, {
          ...PLOT_RENDER_OPTIONS,
          observer,
        });

        if (render === "ascii") {
          sendJson(res, 200, {
            kind: "ascii",
            title: scene.title,
            units: scene.units,
            epoch: scene.epoch,
            text,
          });
          return;
        }

        sendJson(res, 200, {
          kind: "scene",
          title: scene.title,
          units: scene.units,
          epoch: scene.epoch,
          text,
          objects: scene.objects,
        });
        return;
      }

      const name = (url.searchParams.get("name") || "saturn").trim();
      let planet;
      try {
        planet = resolvePlanet(name.toLowerCase());
      }
      catch (error) {
        sendJson(res, 400, { error: error.message });
        return;
      }

      const epoch = currentHorizonsEpoch();
      const data = await fetchPlanetarySystem(planet, epoch, false, undefined, observer);

      const objects = data.objects.map(object => ({
        id: object.name,
        name: object.name,
        label: object.marker,
        x: object.positionKm.x,
        y: object.positionKm.y,
      }));

      const text = await renderPlanetarySystem(data, {
        ...PLOT_RENDER_OPTIONS,
        observer,
      });

      if (render === "ascii") {
        sendJson(res, 200, {
          kind: "ascii",
          title: `${planet.name} planetary system`,
          units: "km",
          epoch: data.epochUTC,
          text,
        });
        return;
      }

      sendJson(res, 200, {
        kind: "scene",
        title: `${planet.name} planetary system`,
        units: "km",
        epoch: data.epochUTC,
        text,
        objects,
      });
      return;
    }
    catch (error) {
      console.error("Plot request failed:", error);
      sendJson(res, 502, { error: error.message || "Could not fetch plot data" });
      return;
    }
  }

  if (url.pathname === "/" || url.pathname === "/index.html") {
    try {
      const html = await readFile(path.join(here, "..", "public", "index.html"));
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(html);
    }
    catch {
      res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Could not read index.html");
    }
    return;
  }

  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Not found");
});

server.listen(port, () => {
  console.log(`Open http://localhost:${port}`);
});
