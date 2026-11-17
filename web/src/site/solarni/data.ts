// Loads every file the Solarni page needs. Everything is a static file under /data (no keys, no external services).
import type { Feature, FeatureCollection, MultiPolygon, Polygon } from "geojson";
import { parseFeatures, type RawSolarFeatures, type SolarConfig, type SolarFeatureSet, type YieldRasterMeta } from "../../analysis/solar";
import { polysFromGeoJSON, protectedCellIds } from "./model";
import { fetchData } from "../../data/fetchData";

export interface RasterMeta extends YieldRasterMeta {
  crs: string;
  x0: number;
  y1: number;
  cell_m: number;
  width: number;
  height: number;
}

export interface Validation {
  reference: string;
  validation_summary: { n: number; mean_err_kwh_pct: number; mae_kwh_pct: number; max_abs_err_kwh_pct: number; mean_err_irr_pct: number; mae_irr_pct: number };
  validation: Array<{ name: string; pvgis_kwh_kwp: number; model_kwh_kwp: number; err_kwh_pct: number }>;
}

export interface PvgisPlace {
  name: string;
  lat: number;
  lon: number;
  E_m: number[];
  E_y: number;
}

export type MuniFeature = Feature<Polygon | MultiPolygon, { slug: string; name: string }>;

export interface SolarData {
  cfg: SolarConfig;
  fs: SolarFeatureSet;
  /** slug per municipality index of fs.municipalities */
  slugs: string[];
  boundaries: FeatureCollection<Polygon | MultiPolygon, { slug: string; name: string }>;
  protectedGeo: FeatureCollection;
  gridGeo: FeatureCollection;
  protectedIds: Set<string>;
  validation: Validation;
  monthly: PvgisPlace[];
  rasterMeta: RasterMeta;
}

async function json<T>(url: string): Promise<T> {
  const r = await fetchData(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return (await r.json()) as T;
}

export async function loadSolarData(): Promise<SolarData> {
  const base = "/data/solar/";
  const [cfg, raw, boundaries, protectedGeo, gridGeo, validation, monthly, rasterMeta] = await Promise.all([
    json<SolarConfig>(base + "config.json"),
    json<RawSolarFeatures & { slugs: string[] }>(base + "features_r8.json"),
    json<SolarData["boundaries"]>("/data/boundaries.json"),
    json<FeatureCollection>(base + "protected.json"),
    json<FeatureCollection>(base + "grid_lines.json"),
    json<Validation>(base + "validation.json"),
    json<{ places: PvgisPlace[] }>(base + "pvgis_monthly.json"),
    json<RasterMeta>(base + "yield_meta.json"),
  ]);
  const fs = parseFeatures(raw);
  const protectedIds = protectedCellIds(fs, polysFromGeoJSON(protectedGeo as never));
  return { cfg, fs, slugs: raw.slugs, boundaries, protectedGeo, gridGeo, protectedIds, validation, monthly: monthly.places, rasterMeta };
}

/** Fetch a .bin.gz file. Some servers (Vite dev) already gunzip it, so decompress only when the size does not match and the gzip magic bytes are there. */
async function loadGz(url: string, expected: number): Promise<Uint8Array> {
  const r = await fetchData(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  let buf = new Uint8Array(await r.arrayBuffer());
  if (buf.length !== expected && buf[0] === 0x1f && buf[1] === 0x8b) {
    const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"));
    buf = new Uint8Array(await new Response(stream).arrayBuffer());
  }
  if (buf.length !== expected) throw new Error(`${url} has ${buf.length} bytes, expected ${expected}`);
  return buf;
}

/** The 100 m yield grid: one byte per cell. */
export function loadYieldBytes(meta: RasterMeta): Promise<Uint8Array> {
  return loadGz("/data/solar/yield_100m.bin.gz", meta.width * meta.height);
}

export interface TerrainPlanes {
  /** byte / 2 = degrees, 255 = no data */
  slope: Uint8Array;
  /** byte * 10 = metres, 255 = no data */
  elevation: Uint8Array;
  /** byte * 10 = ESA WorldCover class, 255 = no data */
  cover: Uint8Array;
}

/** Slope, elevation and land cover on the same 100 m grid as the yield (about 3 MB, loaded on first use). */
export async function loadTerrain(meta: RasterMeta): Promise<TerrainPlanes> {
  const n = meta.width * meta.height;
  const all = await loadGz("/data/solar/terrain_100m.bin.gz", n * 3);
  return { slope: all.subarray(0, n), elevation: all.subarray(n, 2 * n), cover: all.subarray(2 * n, 3 * n) };
}
