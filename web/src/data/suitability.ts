import { fetchData } from "./fetchData";
import type { GridInfo } from "../analysis/grid";
import { gunzip } from "./decode";

export type Confidence = "visoka" | "srednja" | "niska";

export interface Zone {
  id: number; // rank in the Python build, best first
  cells: number;
  area_m2: number;
  mean_score: number;
  max_score: number;
  centroid_lonlat: [number, number];
  bbox_lonlat: [number, number, number, number]; // west, south, east, north
  confidence: Confidence;
  newest_image_day: number | null; // days since 1970-01-01
  mean_n_clear: number;
  factor_means: Record<string, number | null>;
  /** share 0..1 of the zone's cells that WorldCover calls tree cover (label only, since 2026-11-10) */
  tree_share?: number;
  /** share 0..1 of the zone's cells inside an OSM orchard or vineyard (label only) */
  osm_plantation_share?: number;
  /** raw zone means for the variety check (since 2026-11-18): chill_cp_p10 = Chill Portions reached in 9 of 10 winters */
  values?: Record<string, number | null>;
}

export interface CropInfo {
  id: string;
  label: string;
  region: "north" | "south" | "all";
  /** "ecocrop": scored only on global FAO ECOCROP ranges, not validated in Montenegro */
  basis?: "ecocrop";
  /** score at most max_score where late frost hits in at least min_share of the years (since 2026-11-19) */
  late_frost_cap?: { key: string; min_share: number; max_score: number };
}

export interface SuitabilityIndex {
  status: string;
  crops: CropInfo[];
  /** crops with a profile but no data yet (owner decision 2026-11-19): shown in the crop grid as "uskoro" */
  coming_soon?: { id: string; label: string; basis?: "ecocrop" }[];
  municipalities: { slug: string; name: string }[];
}

export interface MunicipalityResult extends GridInfo {
  crop: string;
  municipality: string;
  summary: { zone_count: number; best_area_ha: number | null; best_score: number | null };
  nearest_with_zones: string | null;
  /** km from the border of this municipality to the closest zone of at least 1 ha (straight line); null with zones */
  nearest_zone_km?: number | null;
  /** true only when no opština has a zone of this crop (written with nearest_with_zones) */
  no_zones_anywhere?: boolean;
  /** zones never cross the edge of a block of this many cells (0 or missing: no blocks, older files) */
  zone_block_cells?: number;
  zones: Zone[]; // best first, at most 1500
  scores: Uint8Array; // 0..100, 255 = no data
}

/** Where files come from: the browser fetches them, tests read them from disk. */
export interface Source {
  json(path: string): Promise<unknown>;
  bytes(path: string): Promise<ArrayBuffer>;
}

export function browserSource(base = `${import.meta.env.BASE_URL}data/suitability/`): Source {
  const get = async (path: string) => {
    const res = await fetchData(base + path);
    if (!res.ok) throw new Error(`Ne mogu učitati ${path} (${res.status})`);
    return res;
  };
  return {
    json: async (path) => (await get(path)).json(),
    bytes: async (path) => (await get(path)).arrayBuffer(),
  };
}

export async function loadIndex(source: Source): Promise<SuitabilityIndex> {
  return (await source.json("index.json")) as SuitabilityIndex;
}

export async function loadMunicipality(source: Source, crop: string, slug: string): Promise<MunicipalityResult> {
  const [meta, packed] = await Promise.all([
    source.json(`${crop}/${slug}.json`) as Promise<Omit<MunicipalityResult, "scores">>,
    source.bytes(`${crop}/${slug}.bin.gz`),
  ]);
  const scores = await gunzip(packed);
  if (scores.length !== meta.width * meta.height) {
    throw new Error(`Veličina mreže ne odgovara za ${crop}/${slug}`);
  }
  return { ...meta, scores };
}

/** <crop>/<slug>.frost.bin.gz: late frost in % of years where the late-frost cap lowered the score, 0 elsewhere. */
export async function loadFrostCap(source: Source, crop: string, slug: string): Promise<Uint8Array> {
  return gunzip(await source.bytes(`${crop}/${slug}.frost.bin.gz`));
}

/** <slug>/public.bin.gz, same grid as the scores: 1 = public green (parks, pitches, cemeteries, green around apartment blocks), never scored. */
export async function loadPublicGreen(source: Source, slug: string): Promise<Uint8Array> {
  return gunzip(await source.bytes(`${slug}/public.bin.gz`));
}

/** <slug>/built.bin.gz, same grid as the scores: 1 = building footprint or built-up land (industry, shops, quarries...), never scored. */
export async function loadBuilt(source: Source, slug: string): Promise<Uint8Array> {
  return gunzip(await source.bytes(`${slug}/built.bin.gz`));
}
