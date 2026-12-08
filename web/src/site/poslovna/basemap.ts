// Everything that touches map TILES for the Poslovna lokacija page lives in this one file, so the host can be swapped in one place.
// Street map: OpenFreeMap vector tiles (OpenMapTiles schema), restyled by us in the site palette. Satellite: EOX Sentinel-2 cloudless.
// Both are free and need no key. Our own layers (hexes, points, borders) never depend on these tiles.
import type { LayerSpecification, Map as MapLibreMap, SourceSpecification } from "maplibre-gl";

export type BaseMode = "streets" | "satellite" | "none";

export const OFM_TILEJSON = "https://tiles.openfreemap.org/planet";
export const OFM_GLYPHS = "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf";
export const EOX_TILES = "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2021_3857/default/g/{z}/{y}/{x}.jpg";

export const BASE_CREDIT: Record<BaseMode, string> = {
  streets: "Podloga: OpenFreeMap, OpenMapTiles, OpenStreetMap contributors",
  satellite: "Podloga: Sentinel-2 cloudless by EOX, CC BY-NC-SA 4.0",
  none: "Bez podloge, prikazani su samo naši slojevi",
};

const C = {
  ground: "#06121B",
  wood: "#0A2B27",
  grass: "#0B2A2C",
  residential: "#0A1B27",
  water: "#0B3F6E",
  building: "#10283A",
  roadMinor: "#1B3A55",
  roadMid: "#2A5D8C",
  roadMajor: "#3E8CC9",
  boundary: "#5AA2EA",
  label: "#DCE8F2",
  labelDim: "#9FB6C7",
  halo: "#02070A",
};

const OMT = "omt";
const label = (extra: Record<string, unknown>): Record<string, unknown> => ({
  "text-font": ["Noto Sans Regular"],
  ...extra,
});
const NAME = ["coalesce", ["get", "name:latin"], ["get", "name"]];

/** Sources of the tile layers. Declared in the style from the start, so a failing host never blocks our own layers. */
export function baseSources(): Record<string, SourceSpecification> {
  return {
    [OMT]: { type: "vector", url: OFM_TILEJSON, attribution: "OpenFreeMap, OpenMapTiles, OpenStreetMap contributors" },
    eox: { type: "raster", tiles: [EOX_TILES], tileSize: 256, maxzoom: 13, attribution: "Sentinel-2 cloudless by EOX" },
  };
}

/** Layers below our data. Each carries `metadata.pl` = "street" (hidden on the satellite), "label" (kept) or "sat". */
export function baseLayers(): LayerSpecification[] {
  const L = (id: string, pl: "street" | "label" | "sat", spec: Record<string, unknown>): LayerSpecification =>
    ({ id, metadata: { pl }, ...spec }) as unknown as LayerSpecification;
  return [
    { id: "bg", type: "background", paint: { "background-color": C.ground } } as LayerSpecification,
    L("sat", "sat", { type: "raster", source: "eox", layout: { visibility: "none" }, paint: { "raster-opacity": 0.82, "raster-saturation": -0.25, "raster-brightness-max": 0.8 } }),
    L("b-wood", "street", { type: "fill", source: OMT, "source-layer": "landcover", filter: ["==", ["get", "class"], "wood"], paint: { "fill-color": C.wood, "fill-opacity": 0.9 } }),
    L("b-grass", "street", { type: "fill", source: OMT, "source-layer": "landcover", filter: ["in", ["get", "class"], ["literal", ["grass", "farmland"]]], paint: { "fill-color": C.grass, "fill-opacity": 0.7 } }),
    L("b-resid", "street", { type: "fill", source: OMT, "source-layer": "landuse", filter: ["in", ["get", "class"], ["literal", ["residential", "suburb", "neighbourhood", "commercial", "retail"]]], paint: { "fill-color": C.residential } }),
    L("b-park", "street", { type: "fill", source: OMT, "source-layer": "park", paint: { "fill-color": C.wood, "fill-opacity": 0.8 } }),
    L("b-water", "street", { type: "fill", source: OMT, "source-layer": "water", paint: { "fill-color": C.water } }),
    L("b-waterway", "street", { type: "line", source: OMT, "source-layer": "waterway", paint: { "line-color": C.water, "line-width": ["interpolate", ["linear"], ["zoom"], 8, 0.6, 14, 2] } }),
    L("b-building", "street", { type: "fill", source: OMT, "source-layer": "building", minzoom: 14, paint: { "fill-color": C.building, "fill-opacity": 0.9, "fill-outline-color": "#1B3A55" } }),
    L("b-road-minor", "street", {
      type: "line", source: OMT, "source-layer": "transportation", minzoom: 13,
      filter: ["in", ["get", "class"], ["literal", ["minor", "service", "tertiary"]]],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": C.roadMinor, "line-width": ["interpolate", ["linear"], ["zoom"], 13, 0.5, 17, 5] },
    }),
    L("b-road-mid", "street", {
      type: "line", source: OMT, "source-layer": "transportation", minzoom: 8,
      filter: ["in", ["get", "class"], ["literal", ["secondary", "primary"]]],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": C.roadMid, "line-width": ["interpolate", ["linear"], ["zoom"], 8, 0.5, 14, 2.4, 17, 8] },
    }),
    L("b-road-major", "street", {
      type: "line", source: OMT, "source-layer": "transportation", minzoom: 6,
      filter: ["in", ["get", "class"], ["literal", ["motorway", "trunk"]]],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": C.roadMajor, "line-width": ["interpolate", ["linear"], ["zoom"], 6, 0.6, 14, 3.4, 17, 10] },
    }),
    L("b-border", "street", { type: "line", source: OMT, "source-layer": "boundary", filter: ["==", ["get", "admin_level"], 2], paint: { "line-color": C.boundary, "line-width": 1.2, "line-dasharray": [3, 2] } }),
    // labels stay on the satellite too
    L("l-road", "label", {
      type: "symbol", source: OMT, "source-layer": "transportation_name", minzoom: 14,
      layout: label({ "symbol-placement": "line", "text-field": NAME, "text-size": 11 }),
      paint: { "text-color": C.labelDim, "text-halo-color": C.halo, "text-halo-width": 1.4 },
    }),
    L("l-poi", "label", {
      type: "symbol", source: OMT, "source-layer": "poi", minzoom: 15.5,
      filter: ["<=", ["get", "rank"], 25],
      layout: label({ "text-field": NAME, "text-size": 11, "text-anchor": "top", "text-offset": [0, 0.4], "text-max-width": 8 }),
      paint: { "text-color": C.labelDim, "text-halo-color": C.halo, "text-halo-width": 1.4 },
    }),
    L("l-suburb", "label", {
      type: "symbol", source: OMT, "source-layer": "place", minzoom: 11, filter: ["in", ["get", "class"], ["literal", ["suburb", "neighbourhood", "quarter"]]],
      layout: label({ "text-field": NAME, "text-size": 11.5 }),
      paint: { "text-color": C.labelDim, "text-halo-color": C.halo, "text-halo-width": 1.4 },
    }),
    L("l-place", "label", {
      type: "symbol", source: OMT, "source-layer": "place", filter: ["in", ["get", "class"], ["literal", ["city", "town", "village"]]],
      layout: label({ "text-font": ["Noto Sans Bold"], "text-field": NAME, "text-size": ["interpolate", ["linear"], ["zoom"], 7, 11, 13, 16] }),
      paint: { "text-color": C.label, "text-halo-color": C.halo, "text-halo-width": 1.6 },
    }),
  ];
}

/** Show the street map, the satellite or nothing. Our own layers are not touched. */
export function setBase(map: MapLibreMap, mode: BaseMode): void {
  const style = map.getStyle();
  if (!style) return;
  for (const l of style.layers) {
    const pl = (l.metadata as { pl?: string } | undefined)?.pl;
    if (!pl) continue;
    const on = mode === "streets" ? pl !== "sat" : mode === "satellite" ? pl !== "street" : false;
    map.setLayoutProperty(l.id, "visibility", on ? "visible" : "none");
  }
}

/** True for a map error that came from one of the tile or glyph hosts (so the page can say the base map is missing, nothing else). */
export function isTileError(e: { sourceId?: string; error?: { message?: string; status?: number } }): boolean {
  return e.sourceId === OMT || e.sourceId === "eox" || /tiles\.openfreemap|tiles\.maps\.eox|fonts\//.test(e.error?.message ?? "");
}
