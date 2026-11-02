import type { Map as MapLibreMap, StyleSpecification } from "maplibre-gl";

const WATER = "#0b3a6b";
const BG = "#0B1822";

/** Words shown by MapLibre's "use two fingers / ctrl + scroll" hint, so the page can still scroll. */
export const MAP_TEXT = {
  "CooperativeGesturesHandler.WindowsHelpText": "Za zumiranje mape koristite Ctrl + skrol",
  "CooperativeGesturesHandler.MacHelpText": "Za zumiranje mape koristite ⌘ + skrol",
  "CooperativeGesturesHandler.MobileHelpText": "Mapu pomjerajte sa dva prsta",
};

// All tile hosts live in this one file, so a host can be swapped without touching the pages.
// Both are optional: when a host does not answer, the map keeps its dark background and our own layers.
const VECTOR_URL = "https://tiles.openfreemap.org/planet";
const GLYPHS = "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf";
const SAT_TILES = "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2021_3857/default/g/{z}/{y}/{x}.jpg";

/** Ids of the layers that the satellite image replaces (flat land and water colours of the vector style). */
const VECTOR_GROUND = ["wood", "grass", "water", "waterway"];

/**
 * Dark basemap: Sentinel-2 cloudless imagery (EOX, CC BY-NC 4.0) under roads and place names from OpenFreeMap
 * (OpenMapTiles schema, OpenStreetMap data). No API key. `satellite: false` shows the calm vector colours instead.
 */
export function basemapStyle(opts: { satellite?: boolean } = {}): StyleSpecification {
  const sat = opts.satellite ?? true;
  return {
    version: 8,
    glyphs: GLYPHS,
    sources: {
      omt: { type: "vector", url: VECTOR_URL, attribution: "OpenFreeMap, OpenMapTiles, OpenStreetMap contributors" },
      sat: { type: "raster", tiles: [SAT_TILES], tileSize: 256, maxzoom: 13, attribution: "Sentinel-2 cloudless by EOX" },
    },
    layers: [
      { id: "bg", type: "background", paint: { "background-color": BG } },
      { id: "sat", type: "raster", source: "sat", layout: { visibility: sat ? "visible" : "none" }, paint: { "raster-brightness-max": 0.82, "raster-saturation": -0.12, "raster-fade-duration": 200 } },
      { id: "wood", type: "fill", source: "omt", "source-layer": "landcover", layout: { visibility: sat ? "none" : "visible" }, filter: ["==", ["get", "class"], "wood"], paint: { "fill-color": "#0b2a22", "fill-opacity": 0.9 } },
      { id: "grass", type: "fill", source: "omt", "source-layer": "landcover", layout: { visibility: sat ? "none" : "visible" }, filter: ["in", ["get", "class"], ["literal", ["grass", "farmland"]]], paint: { "fill-color": "#0c2d27", "fill-opacity": 0.6 } },
      { id: "water", type: "fill", source: "omt", "source-layer": "water", layout: { visibility: sat ? "none" : "visible" }, paint: { "fill-color": WATER } },
      { id: "waterway", type: "line", source: "omt", "source-layer": "waterway", layout: { visibility: sat ? "none" : "visible" }, paint: { "line-color": WATER, "line-width": 1 } },
      {
        id: "roads", type: "line", source: "omt", "source-layer": "transportation", minzoom: 8,
        filter: ["in", ["get", "class"], ["literal", ["motorway", "trunk", "primary", "secondary"]]],
        paint: { "line-color": "#6FB8E6", "line-opacity": 0.7, "line-width": ["interpolate", ["linear"], ["zoom"], 8, 0.6, 14, 2.4] },
      },
      {
        id: "places", type: "symbol", source: "omt", "source-layer": "place",
        filter: ["in", ["get", "class"], ["literal", ["city", "town", "village"]]],
        layout: {
          "text-field": ["coalesce", ["get", "name:latin"], ["get", "name"]],
          "text-font": ["Noto Sans Regular"],
          "text-size": ["interpolate", ["linear"], ["zoom"], 7, 11, 13, 15],
        },
        paint: { "text-color": "#E8EEF3", "text-halo-color": "#02070A", "text-halo-width": 1.4 },
      },
    ],
  };
}

/** Switch between satellite imagery and the vector colours. Safe to call before the style has loaded. */
export function setSatellite(map: MapLibreMap, on: boolean): void {
  if (!map.getLayer("sat")) return;
  map.setLayoutProperty("sat", "visibility", on ? "visible" : "none");
  for (const id of VECTOR_GROUND) if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on ? "none" : "visible");
}
