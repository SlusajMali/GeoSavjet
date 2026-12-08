// The only file of the Voda page that talks to map tile hosts, so a host can be swapped here alone.
//   OpenFreeMap vector tiles (https://openfreemap.org, OpenMapTiles schema, OpenStreetMap data), restyled in our own dark water palette.
//   EOX Sentinel-2 cloudless satellite tiles (CC BY-NC-SA 4.0), switched on by the satellite toggle.
// Both are optional: when a host does not answer the map keeps its dark ground and all of our own layers.
import type { Map as MapLibreMap } from "maplibre-gl";

const env = import.meta.env as Record<string, string | undefined>;
const VECTOR_URL = env.VITE_BASEMAP_VECTOR_URL ?? "https://tiles.openfreemap.org/planet";
const GLYPHS = env.VITE_BASEMAP_GLYPHS_URL ?? "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf";
const SAT_TILES = env.VITE_BASEMAP_SAT_URL ?? "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2021_3857/default/g/{z}/{y}/{x}.jpg";

export const ATTRIBUTION_VECTOR = "Podloga: OpenFreeMap, OpenMapTiles, OpenStreetMap contributors";
export const ATTRIBUTION_SAT = "Satelitski snimak: Sentinel-2 cloudless by EOX (CC BY-NC-SA 4.0)";

/** Water palette (Colour.pallete2_water.monitoring): black #050D10, light blue #0099FF, deep teal #0A6BB5, cyan #66C2FF, off-white #FDFDFE. */
const C = { land: "#07151B", wood: "#0A1D1D", grass: "#0A1B1F", water: "#0F3B47", waterLine: "#2F6E78", label: "#8FC8D3", halo: "#02070A" };

export type BasemapState = "loading" | "ok" | "failed";
export interface Basemap {
  readonly state: BasemapState;
  satellite: boolean;
  setSatellite(on: boolean): void;
}

/** The overview map opens on the satellite picture; the "Satelitska podloga" button switches to the dark vector base. */
export const SATELLITE_FIRST = true;

/**
 * Starts downloading the satellite tiles the first view will need, before the map exists (the page still loads its water files).
 * The tile host sends cache headers (max-age one week, Vary: Origin), so the map's own CORS requests for the same URLs come from the
 * browser cache and the picture is there on the first frame. Mirrors MapLibre's maths: fit `bounds` with `padding` into a w x h box,
 * 512 px world at zoom 0, 256 px raster tiles one zoom higher, rounded. Best effort: errors are ignored, at most `cap` requests.
 */
export function preloadSatellite(bounds: [number, number, number, number], w: number, h: number, padding = 30, cap = 48): void {
  if (!SATELLITE_FIRST || w < 50 || h < 50 || typeof fetch !== "function") return;
  const mx = (lon: number) => (lon + 180) / 360;
  const my = (lat: number) => { const s = Math.sin((lat * Math.PI) / 180); return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };
  const [w0, s0, e0, n0] = bounds;
  const x0 = mx(w0), x1 = mx(e0), y0 = my(n0), y1 = my(s0);
  const z = Math.min(Math.log2((w - 2 * padding) / (512 * (x1 - x0))), Math.log2((h - 2 * padding) / (512 * (y1 - y0))));
  const tz = Math.max(0, Math.min(13, Math.round(z + 1)));
  // the visible area around the centre of the bounds, in world fractions
  const world = 512 * 2 ** z;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, hx = w / 2 / world, hy = h / 2 / world;
  const n = 2 ** tz;
  const tx0 = Math.max(0, Math.floor((cx - hx) * n)), tx1 = Math.min(n - 1, Math.floor((cx + hx) * n));
  const ty0 = Math.max(0, Math.floor((cy - hy) * n)), ty1 = Math.min(n - 1, Math.floor((cy + hy) * n));
  const urls: string[] = [];
  for (let y = ty0; y <= ty1; y++) for (let x = tx0; x <= tx1; x++) urls.push(SAT_TILES.replace("{z}", String(tz)).replace("{x}", String(x)).replace("{y}", String(y)));
  // centre tiles first, so the middle of the map is ready earliest
  const mid = ((tx0 + tx1) / 2), midY = ((ty0 + ty1) / 2);
  const key = (u: string) => { const m = /\/(\d+)\/(\d+)\/(\d+)\.\w+$/.exec(u); return m ? Math.hypot(Number(m[3]) - mid, Number(m[2]) - midY) : 0; };
  for (const u of urls.sort((a, b) => key(a) - key(b)).slice(0, cap)) {
    fetch(u, { mode: "cors", credentials: "same-origin" }).then((r) => r.blob()).catch(() => undefined);
  }
}

/** Adds the basemap layers at the bottom of the style. Call before adding our own layers. */
export function addBasemap(map: MapLibreMap, onState: (s: BasemapState) => void, satellite = SATELLITE_FIRST, onSat: (ok: boolean) => void = () => undefined): Basemap {
  let state: BasemapState = "loading";
  const set = (s: BasemapState) => { if (s !== state) { state = s; onState(s); } };
  const bm: Basemap = { get state() { return state; }, satellite, setSatellite: () => undefined };
  const vec = satellite ? "none" : "visible";
  try {
    map.setGlyphs(GLYPHS);
    map.addSource("bm-vector", { type: "vector", url: VECTOR_URL });
    map.addSource("bm-sat", { type: "raster", tiles: [SAT_TILES], tileSize: 256, maxzoom: 13, attribution: ATTRIBUTION_SAT });
    map.addLayer({ id: "bm-sat", type: "raster", source: "bm-sat", layout: { visibility: satellite ? "visible" : "none" }, paint: { "raster-opacity": 0.88, "raster-brightness-max": 0.78, "raster-saturation": -0.25, "raster-fade-duration": 200 } });
    map.addLayer({ id: "bm-wood", type: "fill", source: "bm-vector", "source-layer": "landcover", layout: { visibility: vec }, filter: ["==", ["get", "class"], "wood"], paint: { "fill-color": C.wood } });
    map.addLayer({ id: "bm-grass", type: "fill", source: "bm-vector", "source-layer": "landcover", layout: { visibility: vec }, filter: ["in", ["get", "class"], ["literal", ["grass", "farmland"]]], paint: { "fill-color": C.grass } });
    map.addLayer({ id: "bm-water", type: "fill", source: "bm-vector", "source-layer": "water", layout: { visibility: vec }, paint: { "fill-color": C.water } });
    map.addLayer({
      id: "bm-waterway", type: "line", source: "bm-vector", "source-layer": "waterway", minzoom: 8, layout: { visibility: vec },
      paint: { "line-color": C.waterLine, "line-width": ["interpolate", ["linear"], ["zoom"], 8, 0.4, 13, 1.4], "line-opacity": 0.8 },
    });
    map.addLayer({
      id: "bm-place", type: "symbol", source: "bm-vector", "source-layer": "place", minzoom: 7,
      filter: ["in", ["get", "class"], ["literal", ["city", "town"]]],
      layout: { "text-field": ["coalesce", ["get", "name:latin"], ["get", "name"]], "text-font": ["Noto Sans Regular"], "text-size": ["interpolate", ["linear"], ["zoom"], 7, 10, 12, 13], "text-anchor": "center", "text-max-width": 8 },
      paint: { "text-color": C.label, "text-halo-color": C.halo, "text-halo-width": 1.4, "text-opacity": 0.9 },
    });
  } catch {
    set("failed");
    return bm;
  }
  map.on("sourcedata", (e) => {
    if (e.sourceId === "bm-vector" && e.isSourceLoaded) set("ok");
    if (e.sourceId === "bm-sat" && e.isSourceLoaded && bm.satellite) onSat(true);
  });
  map.on("error", (e) => {
    const id = (e as unknown as { sourceId?: string }).sourceId;
    if (id === "bm-vector" && state !== "ok") set("failed");
    if (id === "bm-sat") onSat(false);
  });
  setTimeout(() => { if (state === "loading") set("failed"); }, 9000);

  bm.setSatellite = (on: boolean) => {
    bm.satellite = on;
    const vis = (id: string, v: boolean) => map.getLayer(id) && map.setLayoutProperty(id, "visibility", v ? "visible" : "none");
    vis("bm-sat", on);
    for (const id of ["bm-wood", "bm-grass", "bm-water", "bm-waterway"]) vis(id, !on);
  };
  return bm;
}

export const GROUND = C.land;
