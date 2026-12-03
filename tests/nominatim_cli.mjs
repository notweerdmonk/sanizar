const BASE_URL = "https://nominatim.openstreetmap.org";
const HEADERS = {
  "User-Agent": "MyGeocodingCLI/0.1 (wrdmnk@gmail.com)",
};

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function checkHealth() {
  const res = await fetch(`${BASE_URL}/status?format=json`, { headers: HEADERS });
  if (!res.ok) {
    throw new Error(`HTTP error during health check: ${res.status}`);
  }
  const data = await res.json();
  if (data.status !== 0) {
    throw new Error(`Nominatim health check failed: ${data.message} (code ${data.status})`);
  }
  console.log(`Health check OK (DB updated: ${data.data_updated})`);
}

async function searchPlace(query, limit = 1) {
  const params = new URLSearchParams({
    q: query,
    format: "jsonv2",
    limit: String(limit),
  });
  const res = await fetch(`${BASE_URL}/search?${params}`, { headers: HEADERS });
  if (!res.ok) {
    throw new Error(`Search request failed: ${res.status}`);
  }
  return res.json();
}

async function lookupOsmIds(osmIds) {
  const params = new URLSearchParams({
    osm_ids: osmIds,
    format: "jsonv2",
  });
  const res = await fetch(`${BASE_URL}/lookup?${params}`, { headers: HEADERS });
  if (!res.ok) {
    throw new Error(`Lookup request failed: ${res.status}`);
  }
  return res.json();
}

async function reverseGeocode(lat, lon, zoom = 18) {
  const params = new URLSearchParams({
    lat: String(lat),
    lon: String(lon),
    zoom: String(zoom),
    format: "jsonv2",
  });
  const res = await fetch(`${BASE_URL}/reverse?${params}`, { headers: HEADERS });
  if (!res.ok) {
    throw new Error(`Reverse geocode request failed: ${res.status}`);
  }
  const data = await res.json();
  // /reverse returns a single object (or { error: "..." }) instead of an array
  return data.error ? [] : [data];
}

function printUsage() {
  console.error("Usage:");
  console.error("  node nominatim_cli.js search \"<place query>\" [limit]");
  console.error("  node nominatim_cli.js lookup \"<osm_ids>\"          (e.g., W104393803 or R146656,N240109189)");
  console.error("  node nominatim_cli.js reverse <lat> <lon> [zoom]   (zoom: 0-18, default 18)");
}

async function main() {
  const [, , command, arg1, arg2, arg3] = process.argv;

  if (!command || !["search", "lookup", "reverse"].includes(command)) {
    printUsage();
    process.exit(1);
  }

  // Validate required arguments per command
  if ((command === "search" || command === "lookup") && !arg1) {
    printUsage();
    process.exit(1);
  }

  if (command === "reverse" && (arg1 === undefined || arg2 === undefined || isNaN(Number(arg1)) || isNaN(Number(arg2)))) {
    printUsage();
    process.exit(1);
  }

  try {
    await checkHealth();
    await sleep(1000); // Respect public API limit of 1 request/second

    let results = [];

    if (command === "search") {
      results = await searchPlace(arg1, arg2 ? Number(arg2) : 1);
    }
    else if (command === "lookup") {
      results = await lookupOsmIds(arg1);
    }
    else if (command === "reverse") {
      results = await reverseGeocode(Number(arg1), Number(arg2), arg3 ? Number(arg3) : 18);
    }

    if (!results.length) {
      console.log("No matching results found.");
      return;
    }

    for (const item of results) {
      const prefix = (item.osm_type || "")?.toUpperCase() || "";
      console.log(`\nName: ${item.display_name}`);
      console.log(`OSM ID: ${prefix}${item.osm_id}`);
      console.log(`Latitude: ${item.lat}, Longitude: ${item.lon}`);
    }
  }
  catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  }
}

main();
