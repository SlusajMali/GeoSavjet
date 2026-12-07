import { fetchData } from "./fetchData";
import type { GridInfo } from "../analysis/grid";
import { gunzip } from "./decode";

export type Confidence = "visoka" | "srednja" | "niska";

/**
 * Folder of the suitability grids under public/data: the ONE place that picks the build (B10 swaps it in one line).
 * v1 ("suitability") by default; set VITE_SUITABILITY_DIR=suitability-v2 (web/.env.local or the shell) to preview model v2.
 */
export const SUITABILITY_DIR: string = (import.meta.env.VITE_SUITABILITY_DIR as string | undefined)?.trim() || "suitability";

/** URL of the suitability folder, e.g. "/data/suitability/" (base = Vite BASE_URL). */
export function suitabilityBase(base: string = import.meta.env.BASE_URL, dir: string = SUITABILITY_DIR): string {
  return `${base}data/${dir}/`;
}

/** FAO class of a zone (model v2): S1 "vrlo pogodno", S2 "pogodno uz ograničenja". */
export type ZoneClass = "S1" | "S2";

/** One limiting code of <crop>/<slug>.limiting.bin.gz with its plain Bosnian name (index.json "criteria"). */
export interface Criterion {
  code: number;
  id: string;
  label_bs: string;
}

export interface Zone {
  id: number; // rank in the Python build, best first
  cells: number;
  area_m2: number;
  mean_score: number;
  max_score: number;
  centroid_lonlat: [number, number];
  bbox_lonlat: [number, number, number, number]; // west, south, east, north
  confidence: Confidence;
  /** model v2: S1 or S2 (S1 when the mean index is above 75 and at least half the cells are class 1) */
  class?: ZoneClass;
  /** model v2: criterion id that limits most cells of the zone ("forest" for the forest cap); null = no limit */
  limiting?: string | null;
  /** model v2: zone means of the FAO ratings, 0..100 per criterion id */
  rating_means?: Record<string, number | null>;
  /** v1 only (removed in B10): days since 1970-01-01 of the newest clear image */
  newest_image_day?: number | null;
  /** v1 only (removed in B10) */
  mean_n_clear?: number;
  /** v1 only (removed in B10): factor means 0..1; model v2 zones carry rating_means instead */
  factor_means?: Record<string, number | null>;
  /** share 0..1 of the zone's cells that WorldCover calls tree cover (label only, since 2026-11-10) */
  tree_share?: number;
  /** share 0..1 of the zone's cells inside an OSM orchard or vineyard (label only) */
  osm_plantation_share?: number;
  /** raw zone means for the variety check (since 2026-11-18): chill_cp_p10 = Chill Portions reached in 9 of 10 winters;
   * model v2 adds late_frost_pct (% of years with late frost in the crop's own bloom window) */
  values?: Record<string, number | null>;
}

export interface CropInfo {
  id: string;
  label: string;
  region: "north" | "south" | "all";
  /** v1 only (removed in B10): score at most max_score where late frost hits in at least min_share of the years */
  late_frost_cap?: { key: string; min_share: number; max_score: number };
}

export interface SuitabilityIndex {
  status: string;
  crops: CropInfo[];
  /** crops with a profile but no data yet (owner decision 2026-11-19): shown in the crop grid as "uskoro" */
  coming_soon?: { id: string; label: string }[];
  municipalities: { slug: string; name: string }[];
  /** model v2: every limiting code with its Bosnian name, in code order (absent in v1) */
  criteria?: Criterion[];
}

/** Municipality summary: v1 has zone_count/best_*, model v2 adds the class counts and areas. */
export interface Summary {
  zone_count: number;
  best_area_ha: number | null;
  best_score: number | null;
  zone_count_s1?: number;
  zone_count_s2?: number;
  s1_area_ha?: number;
  s2_area_ha?: number;
  s3_area_ha?: number;
  canyon_area_ha?: number | null;
}

export interface MunicipalityResult extends GridInfo {
  crop: string;
  municipality: string;
  summary: Summary;
  nearest_with_zones: string | null;
  /** model v2: class of the nearest zone (S1, or S2 only when no municipality has S1); absent in older files */
  nearest_kind?: ZoneClass | null;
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

export function browserSource(base = suitabilityBase()): Source {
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

/** True for a model v2 file (class areas in the summary): read classes, limiting and mask files, not v1 bands. */
export function isV2Result(r: Pick<MunicipalityResult, "summary">): boolean {
  return typeof r.summary.s1_area_ha === "number";
}

export interface MunicipalityResultV2 extends MunicipalityResult {
  /** <crop>/<slug>.class.bin.gz: 1 S1, 2 S2, 3 S3, 4 N, 0 no data (255 masked, if a build writes it) */
  classes: Uint8Array;
  /** <crop>/<slug>.limiting.bin.gz: index.json criteria code of the lowest rating, 0 = none */
  limiting: Uint8Array;
}

async function grid(source: Source, path: string, cells: number): Promise<Uint8Array> {
  const out = await gunzip(await source.bytes(path));
  if (out.length !== cells) throw new Error(`Veličina mreže ne odgovara za ${path}`);
  return out;
}

/** The class grid alone (neighbouring municipalities need no limiting grid). */
export const loadClasses = (source: Source, crop: string, slug: string, cells: number) => grid(source, `${crop}/${slug}.class.bin.gz`, cells);

/** The class and limiting grids of a model v2 build, for a result already loaded (cells = width * height). */
export async function loadClassGrids(source: Source, crop: string, slug: string, cells: number): Promise<{ classes: Uint8Array; limiting: Uint8Array }> {
  const [classes, limiting] = await Promise.all([
    grid(source, `${crop}/${slug}.class.bin.gz`, cells),
    grid(source, `${crop}/${slug}.limiting.bin.gz`, cells),
  ]);
  return { classes, limiting };
}

/** Scores plus the class and limiting grids of a model v2 build. */
export async function loadMunicipalityV2(source: Source, crop: string, slug: string): Promise<MunicipalityResultV2> {
  const base = await loadMunicipality(source, crop, slug);
  return { ...base, ...(await loadClassGrids(source, crop, slug, base.width * base.height)) };
}

/** <slug>/mask_reason.bin.gz (why a cell has no score, codes 1-8, 0 = not masked) and <slug>/mask_label.bin.gz
 * (label of a cell that stays, codes 1-6, 0 = none), same grid as the scores. Texts: explain/classes.ts. */
export async function loadMaskV2(source: Source, slug: string, cells: number): Promise<{ reason: Uint8Array; label: Uint8Array; canyon?: Uint8Array }> {
  const [reason, label, canyon] = await Promise.all([grid(source, `${slug}/mask_reason.bin.gz`, cells), grid(source, `${slug}/mask_label.bin.gz`, cells),
    grid(source, `${slug}/canyon.bin.gz`, cells).catch(() => undefined)]); // <slug>/canyon.bin.gz: 1 = canyon cell; optional, the card falls back to the general line
  return { reason, label, canyon };
}

/** v1 only (removed in B10; model v2 has no frost cap file). <crop>/<slug>.frost.bin.gz: late frost in % of years where the late-frost cap lowered the score, 0 elsewhere. */
export async function loadFrostCap(source: Source, crop: string, slug: string): Promise<Uint8Array> {
  return gunzip(await source.bytes(`${crop}/${slug}.frost.bin.gz`));
}

/** v1 only (removed in B10; model v2: loadMaskV2 reason 1). <slug>/public.bin.gz, same grid as the scores: 1 = public green (parks, pitches, cemeteries, green around apartment blocks), never scored. */
export async function loadPublicGreen(source: Source, slug: string): Promise<Uint8Array> {
  return gunzip(await source.bytes(`${slug}/public.bin.gz`));
}

/** v1 only (removed in B10; model v2: loadMaskV2 reasons 2-8). <slug>/built.bin.gz, same grid as the scores: 1 = building footprint or built-up land (industry, shops, quarries...), never scored. */
export async function loadBuilt(source: Source, slug: string): Promise<Uint8Array> {
  return gunzip(await source.bytes(`${slug}/built.bin.gz`));
}
