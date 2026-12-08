// The only file of the Solarni page that talks to a tile server, so the host can be swapped in one place.
// Two keyless free bases: OpenFreeMap vector tiles (OpenMapTiles schema, restyled here in the site palette) and the EOX Sentinel-2
// cloudless satellite mosaic. Both are added AFTER our own layers exist, so if a tile server is down the map still draws every layer of ours.
import type { Map as MapLibreMap, LayerSpecification } from "maplibre-gl";

export type BaseMode = "dark" | "sat";
/** The page opens on the satellite picture; the "Karta" button switches to the vector base. */
export const DEFAULT_BASE: BaseMode = "sat";

const OFM = "https://tiles.openfreemap.org/planet";
/** Put this in the map's initial style: labels need it, and nothing is requested until a text layer exists. */
export const BASE_GLYPHS = "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf";
const EOX = "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2021_3857/default/g/{z}/{y}/{x}.jpg";

export const BASE_CREDIT = {
  dark: "OpenFreeMap, OpenMapTiles, OpenStreetMap contributors",
  sat: "Sentinel-2 cloudless by EOX (CC BY-NC-SA 4.0)",
};

// site palette, natural colours for land and water (no pink, no plum)
const WATER = "#0B2E45";
const WOOD = "#0A2A24";
const GRASS = "#0A211E";
const TOWN = "#0E1D28";
const ROAD_MAIN = "#2D6A94";
const ROAD_SEC = "#1F4764";
const ROAD_MIN = "#173448";
const INK = "#E8EEF3";
const MUTED = "#B9C6CF";
const NIGHT = "#02070A";

const OPEN = ["literal", ["motorway", "trunk", "primary"]] as const;

const vec = (id: string, layer: string, type: LayerSpecification["type"], extra: Record<string, unknown>): LayerSpecification =>
  ({ id: `bm-${id}`, type, source: "bm-ofm", "source-layer": layer, ...extra }) as LayerSpecification;

/** Vector layers that sit below our data. */
function baseLayers(): LayerSpecification[] {
  return [
    vec("land", "landcover", "fill", { filter: ["==", ["get", "class"], "wood"], paint: { "fill-color": WOOD, "fill-opacity": 0.85 } }),
    vec("farm", "landcover", "fill", { filter: ["in", ["get", "class"], ["literal", ["grass", "farmland"]]], paint: { "fill-color": GRASS, "fill-opacity": 0.7 } }),
    vec("town", "landuse", "fill", { filter: ["in", ["get", "class"], ["literal", ["residential", "commercial", "industrial"]]], paint: { "fill-color": TOWN, "fill-opacity": 0.9 } }),
    vec("water", "water", "fill", { paint: { "fill-color": WATER } }),
    vec("waterway", "waterway", "line", { minzoom: 8, paint: { "line-color": WATER, "line-width": ["interpolate", ["linear"], ["zoom"], 8, 0.5, 13, 1.8] } }),
    vec("road-min", "transportation", "line", {
      minzoom: 12,
      filter: ["in", ["get", "class"], ["literal", ["minor", "service", "tertiary"]]],
      paint: { "line-color": ROAD_MIN, "line-width": ["interpolate", ["linear"], ["zoom"], 12, 0.4, 14, 1.4] },
    }),
    vec("road-sec", "transportation", "line", {
      minzoom: 9,
      filter: ["in", ["get", "class"], ["literal", ["secondary"]]],
      paint: { "line-color": ROAD_SEC, "line-width": ["interpolate", ["linear"], ["zoom"], 9, 0.5, 14, 2] },
    }),
    vec("road-main", "transportation", "line", {
      minzoom: 6,
      filter: ["in", ["get", "class"], OPEN],
      paint: { "line-color": ROAD_MAIN, "line-width": ["interpolate", ["linear"], ["zoom"], 6, 0.5, 14, 2.6] },
    }),
  ];
}

/** Country border and place names. They stay on in satellite mode and sit above our raster. */
function topLayers(): LayerSpecification[] {
  const label = (id: string, filter: unknown, size: unknown, minzoom: number): LayerSpecification =>
    vec(id, "place", "symbol", {
      minzoom,
      filter,
      layout: {
        "text-field": ["coalesce", ["get", "name:latin"], ["get", "name"]],
        "text-font": ["Noto Sans Regular"],
        "text-size": size,
        "text-max-width": 8,
      },
      paint: { "text-color": INK, "text-halo-color": NIGHT, "text-halo-width": 1.6, "text-halo-blur": 0.4 },
    });
  return [
    // OSM building footprints (real data), off until the layer is switched on
    vec("building", "building", "fill", { minzoom: 13, layout: { visibility: "none" }, paint: { "fill-color": "#E8EEF3", "fill-opacity": 0.55, "fill-outline-color": NIGHT } }),
    vec("border", "boundary", "line", {
      filter: ["all", ["==", ["get", "admin_level"], 2], ["!=", ["get", "maritime"], 1]],
      paint: { "line-color": MUTED, "line-opacity": 0.7, "line-width": 1.1, "line-dasharray": [4, 2] },
    }),
    label("place-city", ["in", ["get", "class"], ["literal", ["city"]]], ["interpolate", ["linear"], ["zoom"], 5, 12, 10, 18], 5),
    label("place-town", ["==", ["get", "class"], "town"], ["interpolate", ["linear"], ["zoom"], 7, 11, 12, 15], 7),
    label("place-village", ["in", ["get", "class"], ["literal", ["village", "suburb"]]], 12, 10),
  ];
}

export interface BaseHandle {
  setMode(mode: BaseMode): void;
  setBuildings(on: boolean): void;
}

/**
 * Add the basemap under (`before`) and over our own layers. `onFail` fires once when a tile or style request of the base fails, so the page
 * can say, calmly, that the underlay is missing while the data layers keep working.
 */
export function attachBasemap(map: MapLibreMap, before: string, mode: BaseMode, onFail: () => void): BaseHandle {
  let failed = false;
  map.on("error", (e) => {
    const id = (e as unknown as { sourceId?: string }).sourceId;
    if (!failed && id && id.startsWith("bm-")) {
      failed = true;
      onFail();
    }
  });
  map.addSource("bm-ofm", { type: "vector", url: OFM, attribution: BASE_CREDIT.dark });
  map.addSource("bm-eox", { type: "raster", tiles: [EOX], tileSize: 256, maxzoom: 13, attribution: BASE_CREDIT.sat });
  map.addLayer({ id: "bm-sat", type: "raster", source: "bm-eox", layout: { visibility: "none" }, paint: { "raster-opacity": 0.92, "raster-fade-duration": 200 } }, before);
  for (const l of baseLayers()) map.addLayer(l, before);
  for (const l of topLayers()) map.addLayer(l);

  const setMode = (m: BaseMode): void => {
    const sat = m === "sat";
    map.setLayoutProperty("bm-sat", "visibility", sat ? "visible" : "none");
    for (const l of baseLayers()) map.setLayoutProperty(l.id, "visibility", sat ? "none" : "visible");
  };
  setMode(mode);
  const setBuildings = (on: boolean): void => { map.setLayoutProperty("bm-building", "visibility", on ? "visible" : "none"); };
  return { setMode, setBuildings };
}
