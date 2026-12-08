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

// Parcel-scale maps (Moja parcela, parcel outline editor, "Imam svoju parcelu") use MapTiler satellite when VITE_MAPTILER_KEY is set
// (web/.env, never committed); the country map and every map without a key stay on EOX. The key is a browser key limited by origin in MapTiler's account.
const MAPTILER_KEY = (import.meta.env.VITE_MAPTILER_KEY as string | undefined)?.trim() || undefined;
const MAPTILER_ATTRIBUTION = '<a href="https://www.maptiler.com/copyright/" target="_blank" rel="noopener">© MapTiler</a> <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>';
const MAPTILER_LOGO = "https://api.maptiler.com/resources/logo.svg";

/** Tile source of the parcel maps: MapTiler satellite with a key, null without one (the EOX layer stays). */
export function parcelSatellite(key: string | undefined = MAPTILER_KEY) {
  return key
    ? { tiles: [`https://api.maptiler.com/tiles/satellite-v4/{z}/{x}/{y}.jpg?key=${encodeURIComponent(key)}`], tileSize: 256, maxzoom: 19, attribution: MAPTILER_ATTRIBUTION }
    : null;
}
/** How far parcel maps may zoom: 19 on MapTiler, 16 on EOX (its 10 m pixels are blurry beyond that). Fit zoom: where a parcel outline is framed. */
export const parcelMaxZoom = (key: string | undefined = MAPTILER_KEY) => (key ? 19 : 16);
export const parcelFitZoom = (key: string | undefined = MAPTILER_KEY) => (key ? 18 : 15);
export const parcelStartZoom = (key: string | undefined = MAPTILER_KEY) => (key ? 16 : 13);

/** Ids of the layers that the satellite image replaces (flat land and water colours of the vector style). */
const VECTOR_GROUND = ["wood", "grass", "water", "waterway"];

/**
 * Dark basemap: Sentinel-2 cloudless imagery (EOX, CC BY-NC-SA 4.0) under roads and place names from OpenFreeMap
 * (OpenMapTiles schema, OpenStreetMap data). No API key. `satellite: false` shows the calm vector colours instead.
 */
export function basemapStyle(opts: { satellite?: boolean; parcel?: boolean; key?: string } = {}): StyleSpecification {
  const sat = opts.satellite ?? true;
  const mt = parcelSatellite(opts.key ?? MAPTILER_KEY);
  const useMt = !!mt && !!opts.parcel;
  return {
    version: 8,
    glyphs: GLYPHS,
    sources: {
      omt: { type: "vector", url: VECTOR_URL, attribution: "OpenFreeMap, OpenMapTiles, OpenStreetMap contributors" },
      sat: { type: "raster", tiles: [SAT_TILES], tileSize: 256, maxzoom: 13, attribution: "Sentinel-2 cloudless by EOX" },
      ...(mt ? { satmt: { type: "raster" as const, ...mt } } : {}),
    },
    layers: [
      { id: "bg", type: "background", paint: { "background-color": BG } },
      { id: "sat", type: "raster", source: "sat", layout: { visibility: sat && !useMt ? "visible" : "none" }, paint: { "raster-brightness-max": 0.82, "raster-saturation": -0.12, "raster-fade-duration": 200 } },
      ...(mt ? [{ id: "satmt", type: "raster" as const, source: "satmt", layout: { visibility: (sat && useMt ? "visible" : "none") as "visible" | "none" }, paint: { "raster-fade-duration": 200 } }] : []),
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

/** Switch between satellite imagery and the vector colours; `parcel` picks MapTiler where a key exists. Safe to call before the style has loaded. */
export function setSatellite(map: MapLibreMap, on: boolean, parcel = false): void {
  if (!map.getLayer("sat")) return;
  const mt = !!map.getLayer("satmt") && parcel;
  map.setLayoutProperty("sat", "visibility", on && !mt ? "visible" : "none");
  if (map.getLayer("satmt")) map.setLayoutProperty("satmt", "visibility", on && mt ? "visible" : "none");
  for (const id of VECTOR_GROUND) if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on ? "none" : "visible");
  const logo = map.getContainer().querySelector<HTMLElement>(".mt-logo");
  if (logo) logo.hidden = !(on && mt);
}

/** The MapTiler logo their terms ask for, bottom left, shown only while their imagery is. No-op without a key. */
export function addMapTilerLogo(map: MapLibreMap, visible = true): void {
  if (!MAPTILER_KEY || map.getContainer().querySelector(".mt-logo")) return;
  const a = document.createElement("a");
  a.className = "mt-logo";
  a.href = "https://www.maptiler.com/";
  a.target = "_blank";
  a.rel = "noopener";
  a.hidden = !visible;
  a.setAttribute("aria-label", "MapTiler");
  a.style.cssText = "position:absolute;left:8px;bottom:8px;z-index:2;display:block;line-height:0";
  const img = document.createElement("img");
  img.src = MAPTILER_LOGO;
  img.alt = "MapTiler";
  img.height = 20;
  a.append(img);
  map.getContainer().append(a);
}
