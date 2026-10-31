import { cellToLatLng } from "h3-js";

/**
 * Solarni potencijal: ranking of ground-plant sites on an H3 res 8 grid, from features prepared offline in Python
 * (data-prep/scripts/12_build_solar.py). All the scoring maths lives here (no DOM, no fetch) so it can move to FastAPI later.
 * Weights come from the config (privremene tezine, ceka potvrdu strucnjaka). Distances are straight-line.
 * The yield itself (kWh per kWp per year) is a physical model computed offline; it is read here, not recomputed.
 */

export interface Span {
  full: number;
  zero: number;
}

export interface SolarConfig {
  model: { system_loss: number };
  eligible: { max_slope_deg: number; max_elevation_m: number; min_site_ha: number };
  site_score: {
    weights: Record<"yield" | "terrain" | "landcover" | "road" | "grid" | "settlement" | "size", number>;
    yield_kwh_kwp: Span;
    slope_deg: Span;
    north_facing_penalty: number;
    landcover_factor: Record<"bare" | "grass" | "shrub" | "crop", number>;
    road_m: Span;
    grid_m: Span;
    settlement_m: Span;
    size_ha: { full: number };
    high_elevation: { from_m: number; to_m: number; max_penalty: number };
    min_gap_rings: number;
  };
  confidence: {
    low_if_shade_loss_pct_over: number;
    low_if_elevation_m_over: number;
    low_if_mean_slope_over: number;
    low_if_eligible_ha_under: number;
    yield_uncertainty_pct: number;
  };
}

/** One H3 res 8 hexagon. Fields about eligible land are null when the hexagon has none. */
export interface SolarCell {
  id: string;
  muni: number;
  /** mean modelled yield over ALL land cells of the hexagon (kWh per kWp per year): the rooftop view */
  yieldAll: number;
  shadeLossPct: number;
  elevM: number;
  eligibleHa: number;
  /** mean yield over the eligible cells only */
  yieldEligible: number | null;
  slopeDeg: number | null;
  /** degrees clockwise from north, direction the ground faces */
  aspectDeg: number | null;
  shares: { bare: number; grass: number; shrub: number; crop: number } | null;
  roadM: number | null;
  gridM: number | null;
  settlementM: number | null;
  settlementIdx: number | null;
  builtHa: number;
}

export interface SolarFeatureSet {
  res: 8;
  municipalities: string[];
  places: string[];
  cells: SolarCell[];
}

/** The compact file written by the Python build: one array per hexagon, field order in `fields`. */
export interface RawSolarFeatures {
  res: 8;
  fields: string[];
  municipalities: string[];
  places: string[];
  cells: Array<Array<string | number | null>>;
}

export type SolarConfidence = "niska" | "srednja";

export interface SolarFactors {
  yield: number;
  terrain: number;
  landcover: number;
  road: number;
  grid: number;
  settlement: number;
  size: number;
}

export interface SolarSite {
  id: string;
  muni: number;
  lat: number;
  lon: number;
  /** 0..100, procjena */
  score: number;
  /** modelled yield of the eligible land (kWh per kWp per year), procjena */
  kwhPerKwp: number;
  /** same, with the uncertainty margin from the config */
  kwhRange: [number, number];
  /** rough annual energy of ONE hectare of such land (MWh), procjena */
  mwhPerHa: number;
  eligibleHa: number;
  slopeDeg: number;
  aspectDeg: number;
  shares: { bare: number; grass: number; shrub: number; crop: number };
  dominantCover: "bare" | "grass" | "shrub" | "crop";
  roadM: number;
  gridM: number;
  settlementM: number;
  settlementName: string | null;
  shadeLossPct: number;
  elevM: number;
  factors: SolarFactors;
  confidence: SolarConfidence;
  /** Why the confidence is low (empty when it is srednja). */
  lowReasons: Array<"shade" | "elevation" | "slope" | "small">;
}

/** Land of one hectare of ground-mounted plant carries about this much installed power (flat land, v1 guess). */
export const KWP_PER_HA = 600;

/** Turn the compact file into typed cells. */
export function parseFeatures(raw: RawSolarFeatures): SolarFeatureSet {
  const ix = Object.fromEntries(raw.fields.map((f, i) => [f, i]));
  const num = (r: Array<string | number | null>, f: string): number | null => {
    const v = r[ix[f]];
    return v === null || v === undefined ? null : (v as number);
  };
  const cells = raw.cells.map((r): SolarCell => {
    const hasEligible = num(r, "yieldEligible") !== null;
    return {
      id: r[ix.id] as string,
      muni: num(r, "muni") as number,
      yieldAll: num(r, "yieldAll") as number,
      shadeLossPct: num(r, "shadeLossPct") as number,
      elevM: num(r, "elevM") as number,
      eligibleHa: num(r, "eligibleHa") as number,
      yieldEligible: num(r, "yieldEligible"),
      slopeDeg: num(r, "slopeDeg"),
      aspectDeg: num(r, "aspectDeg"),
      shares: hasEligible
        ? { bare: num(r, "shareBare") as number, grass: num(r, "shareGrass") as number, shrub: num(r, "shareShrub") as number, crop: num(r, "shareCrop") as number }
        : null,
      roadM: num(r, "roadM"),
      gridM: num(r, "gridM"),
      settlementM: num(r, "settlementM"),
      settlementIdx: num(r, "settlementIdx"),
      builtHa: num(r, "builtHa") as number,
    };
  });
  return { res: raw.res, municipalities: raw.municipalities, places: raw.places, cells };
}

/** 1 at `full` or closer, 0 at `zero` or farther, linear between. Works for both directions (zero > full or zero < full). */
export function ramp(x: number, s: Span): number {
  if (s.zero === s.full) return x <= s.full ? 1 : 0;
  const t = (x - s.zero) / (s.full - s.zero);
  return Math.max(0, Math.min(1, t));
}

/** Terrain factor: flat is best; steeper is worse; north-facing slopes get an extra penalty (inter-row shading). */
function terrainFactor(slope: number, aspect: number, cfg: SolarConfig): number {
  const s = cfg.site_score;
  const base = ramp(slope, s.slope_deg);
  const north = Math.max(0, Math.cos((aspect * Math.PI) / 180)); // 1 facing north, 0 facing east/west/south
  const weight = Math.min(1, slope / 6); // aspect means nothing on near-flat ground
  return base * (1 - s.north_facing_penalty * north * weight);
}

function dominant(shares: NonNullable<SolarCell["shares"]>): SolarSite["dominantCover"] {
  let best: SolarSite["dominantCover"] = "grass";
  let top = -1;
  for (const k of ["bare", "grass", "shrub", "crop"] as const) {
    if (shares[k] > top) {
      top = shares[k];
      best = k;
    }
  }
  return best;
}

/** Is the hexagon a candidate at all (enough eligible land and every field present)? */
export function isCandidate(c: SolarCell, cfg: SolarConfig): boolean {
  return (
    c.eligibleHa >= cfg.eligible.min_site_ha &&
    c.yieldEligible !== null &&
    c.slopeDeg !== null &&
    c.aspectDeg !== null &&
    c.shares !== null &&
    c.roadM !== null &&
    c.gridM !== null &&
    c.settlementM !== null
  );
}

/** Score 0..100 and the seven factors of a candidate hexagon. */
export function siteScore(c: SolarCell, cfg: SolarConfig): { score: number; factors: SolarFactors } {
  if (!isCandidate(c, cfg)) throw new Error(`Not a candidate: ${c.id}`);
  const s = cfg.site_score;
  const sh = c.shares!;
  const landcover = Math.min(
    1,
    sh.bare * s.landcover_factor.bare + sh.grass * s.landcover_factor.grass + sh.shrub * s.landcover_factor.shrub + sh.crop * s.landcover_factor.crop,
  );
  const factors: SolarFactors = {
    yield: ramp(c.yieldEligible!, s.yield_kwh_kwp),
    terrain: terrainFactor(c.slopeDeg!, c.aspectDeg!, cfg),
    landcover,
    road: ramp(c.roadM!, s.road_m),
    grid: ramp(c.gridM!, s.grid_m),
    settlement: ramp(c.settlementM!, s.settlement_m),
    size: Math.min(1, c.eligibleHa / s.size_ha.full),
  };
  let sum = 0;
  for (const k of Object.keys(factors) as Array<keyof SolarFactors>) sum += s.weights[k] * factors[k];
  const hi = s.high_elevation;
  const snow = hi.max_penalty * ramp(c.elevM, { zero: hi.from_m, full: hi.to_m });
  const score = Math.round(100 * sum * (1 - snow));
  return { score: Math.max(0, Math.min(100, score)), factors };
}

function haversineM(a: [number, number], b: [number, number]): number {
  const p = Math.PI / 180;
  const h = Math.sin(((b[0] - a[0]) * p) / 2) ** 2 + Math.cos(a[0] * p) * Math.cos(b[0] * p) * Math.sin(((b[1] - a[1]) * p) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(h));
}

/** Average distance between neighbouring res 8 hexagon centres (about 1.2 km). */
const SPACING_M = 1220;

function confidenceOf(c: SolarCell, cfg: SolarConfig): { confidence: SolarConfidence; lowReasons: SolarSite["lowReasons"] } {
  const k = cfg.confidence;
  const reasons: SolarSite["lowReasons"] = [];
  if (c.shadeLossPct > k.low_if_shade_loss_pct_over) reasons.push("shade");
  if (c.elevM > k.low_if_elevation_m_over) reasons.push("elevation");
  if ((c.slopeDeg ?? 0) > k.low_if_mean_slope_over) reasons.push("slope");
  if (c.eligibleHa < k.low_if_eligible_ha_under) reasons.push("small");
  return { confidence: reasons.length ? "niska" : "srednja", lowReasons: reasons };
}

/** Build the full site record of one candidate cell. */
export function describeSite(c: SolarCell, fs: SolarFeatureSet, cfg: SolarConfig): SolarSite {
  const { score, factors } = siteScore(c, cfg);
  const [lat, lon] = cellToLatLng(c.id) as [number, number];
  const y = c.yieldEligible!;
  const m = cfg.confidence.yield_uncertainty_pct / 100;
  const { confidence, lowReasons } = confidenceOf(c, cfg);
  return {
    id: c.id,
    muni: c.muni,
    lat,
    lon,
    score,
    kwhPerKwp: y,
    kwhRange: [Math.round(y * (1 - m)), Math.round(y * (1 + m))],
    mwhPerHa: Math.round((y * KWP_PER_HA) / 1000),
    eligibleHa: c.eligibleHa,
    slopeDeg: c.slopeDeg!,
    aspectDeg: c.aspectDeg!,
    shares: c.shares!,
    dominantCover: dominant(c.shares!),
    roadM: c.roadM!,
    gridM: c.gridM!,
    settlementM: c.settlementM!,
    settlementName: c.settlementIdx !== null && c.settlementIdx >= 0 ? (fs.places[c.settlementIdx] ?? null) : null,
    shadeLossPct: c.shadeLossPct,
    elevM: c.elevM,
    factors,
    confidence,
    lowReasons,
  };
}

/** The best `n` candidate sites of one municipality, at least `min_gap_rings` rings apart, each with a breakdown. */
export function topSites(fs: SolarFeatureSet, cfg: SolarConfig, muni: number, n = 3): SolarSite[] {
  const scored = fs.cells
    .filter((c) => c.muni === muni && isCandidate(c, cfg))
    .map((c) => ({ c, s: siteScore(c, cfg).score }))
    .sort((a, b) => b.s - a.s || b.c.yieldEligible! - a.c.yieldEligible! || a.c.id.localeCompare(b.c.id));
  const minM = cfg.site_score.min_gap_rings * SPACING_M * 0.9;
  const picked: SolarSite[] = [];
  for (const { c } of scored) {
    if (picked.length >= n) break;
    const ll = cellToLatLng(c.id) as [number, number];
    if (picked.some((p) => haversineM([p.lat, p.lon], ll) < minM)) continue;
    picked.push(describeSite(c, fs, cfg));
  }
  return picked;
}

export interface MunicipalitySolarSummary {
  muni: number;
  hexagons: number;
  candidates: number;
  /** plain mean over the hexagons of yieldAll (kWh per kWp per year) */
  meanYield: number;
  minYield: number;
  maxYield: number;
  eligibleHa: number;
}

/** Plain numbers for a municipality: the rooftop view (yield of all land) and how much ground-plant land there is. */
export function summarizeMunicipality(fs: SolarFeatureSet, cfg: SolarConfig, muni: number): MunicipalitySolarSummary {
  const cs = fs.cells.filter((c) => c.muni === muni);
  if (cs.length === 0) return { muni, hexagons: 0, candidates: 0, meanYield: 0, minYield: 0, maxYield: 0, eligibleHa: 0 };
  const ys = cs.map((c) => c.yieldAll);
  return {
    muni,
    hexagons: cs.length,
    candidates: cs.filter((c) => isCandidate(c, cfg)).length,
    meanYield: Math.round(ys.reduce((a, b) => a + b, 0) / ys.length),
    minYield: Math.min(...ys),
    maxYield: Math.max(...ys),
    eligibleHa: Math.round(cs.reduce((a, c) => a + c.eligibleHa, 0)),
  };
}

export interface YieldRasterMeta {
  base: number;
  step: number;
  nodata: number;
}

/** Decode one byte of yield_100m.bin.gz to kWh per kWp per year (null = outside Montenegro). */
export function decodeYield(byte: number, meta: YieldRasterMeta): number | null {
  return byte === meta.nodata ? null : Math.round(meta.base + byte * meta.step);
}

/** Compass name (Bosnian) of a direction in degrees from north. */
export function aspectName(deg: number): string {
  const names = ["sjever", "sjeveroistok", "istok", "jugoistok", "jug", "jugozapad", "zapad", "sjeverozapad"];
  return names[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}
