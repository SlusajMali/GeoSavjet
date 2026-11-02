// Filtering and ranking for the Solarni page. Scoring itself stays in src/analysis/solar.ts; this file only applies the
// user's constraints on top of it (no DOM, no fetch). All weights and thresholds are provisional (privremene tezine, ceka potvrdu strucnjaka).
import { cellToLatLng } from "h3-js";
import {
  KWP_PER_HA,
  describeSite,
  isCandidate,
  siteScore,
  type SolarCell,
  type SolarConfig,
  type SolarFeatureSet,
  type SolarSite,
} from "../../analysis/solar";

export type CoverKey = "bare" | "grass" | "shrub" | "crop";

export interface Constraints {
  /** index into the municipality list, null = the whole country */
  muni: number | null;
  maxSlopeDeg: number;
  /** minimum eligible land (ha) in the allowed land cover classes */
  minHa: number;
  /** minimum modelled yield, kWh per kWp per year */
  minYield: number;
  /** null = no limit (straight-line distance) */
  maxRoadM: number | null;
  maxGridM: number | null;
  maxElevM: number;
  /** eight compass sectors, index 0 = north, 1 = north-east, ... clockwise */
  aspects: boolean[];
  covers: Record<CoverKey, boolean>;
  excludeProtected: boolean;
}

export const FLAT_SLOPE_DEG = 3;

export const defaultConstraints = (): Constraints => ({
  muni: null,
  maxSlopeDeg: 10,
  minHa: 5,
  minYield: 1200,
  maxRoadM: 3000,
  maxGridM: 5000,
  maxElevM: 1300,
  aspects: Array(8).fill(true),
  covers: { bare: true, grass: true, shrub: true, crop: true },
  excludeProtected: true,
});

export type Reason = "candidate" | "muni" | "slope" | "area" | "yield" | "road" | "grid" | "elev" | "aspect" | "cover" | "protected";

export const REASON_TEXT: Record<Reason, string> = {
  candidate: "premalo pogodnog zemljišta ili nedostaju podaci",
  muni: "druga opština",
  slope: "nagib veći od odabranog",
  area: "pogodne površine manje od odabrane",
  yield: "proizvodnja manja od odabrane",
  road: "put je dalje od odabranog",
  grid: "dalekovod ili trafostanica su dalje od odabranog",
  elev: "nadmorska visina veća od odabrane",
  aspect: "strana terena nije odabrana",
  cover: "zemljište je druge vrste od odabranih",
  protected: "centar šestougla je u zaštićenom području",
};

export function aspectSector(deg: number): number {
  return Math.round((((deg % 360) + 360) % 360) / 45) % 8;
}

/** Eligible land (ha) that is in one of the allowed cover classes. */
export function allowedHa(c: SolarCell, k: Constraints): number {
  if (!c.shares) return 0;
  let share = 0;
  for (const key of ["bare", "grass", "shrub", "crop"] as const) if (k.covers[key]) share += c.shares[key];
  return c.eligibleHa * share;
}

/** Why a candidate cell fails the constraints (empty list = it passes). */
export function failReasons(c: SolarCell, k: Constraints, cfg: SolarConfig, inProtected: boolean): Reason[] {
  if (!isCandidate(c, cfg)) return ["candidate"];
  const r: Reason[] = [];
  if (k.muni !== null && c.muni !== k.muni) r.push("muni");
  if (c.slopeDeg! > k.maxSlopeDeg) r.push("slope");
  const ha = allowedHa(c, k);
  if (ha < k.minHa) r.push(ha <= 0 ? "cover" : "area");
  if (c.yieldEligible! < k.minYield) r.push("yield");
  if (k.maxRoadM !== null && c.roadM! > k.maxRoadM) r.push("road");
  if (k.maxGridM !== null && c.gridM! > k.maxGridM) r.push("grid");
  if (c.elevM > k.maxElevM) r.push("elev");
  // aspect means nothing on near-flat ground, so flat cells pass whatever sectors are chosen
  if (c.slopeDeg! >= FLAT_SLOPE_DEG && !k.aspects[aspectSector(c.aspectDeg!)]) r.push("aspect");
  if (k.excludeProtected && inProtected) r.push("protected");
  return r;
}

/** A copy of the cell whose eligible land and cover shares reflect only the allowed classes (for scoring and display). */
export function restrictCell(c: SolarCell, k: Constraints): SolarCell {
  if (!c.shares) return c;
  const keys = ["bare", "grass", "shrub", "crop"] as const;
  const total = keys.reduce((s, key) => s + (k.covers[key] ? c.shares![key] : 0), 0);
  if (total <= 0) return c;
  const shares = { bare: 0, grass: 0, shrub: 0, crop: 0 };
  for (const key of keys) shares[key] = k.covers[key] ? c.shares[key] / total : 0;
  return { ...c, eligibleHa: c.eligibleHa * total, shares };
}

export interface ScoredCell {
  cell: SolarCell;
  score: number;
  ha: number;
}

export interface Evaluation {
  /** cells that pass, best first */
  matching: ScoredCell[];
  /** every candidate cell with the reasons it fails (only the failing ones) */
  failed: Map<string, Reason[]>;
}

export function evaluateAll(fs: SolarFeatureSet, cfg: SolarConfig, k: Constraints, protectedIds: ReadonlySet<string>): Evaluation {
  const matching: ScoredCell[] = [];
  const failed = new Map<string, Reason[]>();
  for (const c of fs.cells) {
    if (!isCandidate(c, cfg)) continue;
    const reasons = failReasons(c, k, cfg, protectedIds.has(c.id));
    if (reasons.length) {
      failed.set(c.id, reasons);
      continue;
    }
    const r = restrictCell(c, k);
    matching.push({ cell: r, score: siteScore(r, cfg).score, ha: r.eligibleHa });
  }
  matching.sort((a, b) => b.score - a.score || b.cell.yieldEligible! - a.cell.yieldEligible! || a.cell.id.localeCompare(b.cell.id));
  return { matching, failed };
}

function haversineM(a: [number, number], b: [number, number]): number {
  const p = Math.PI / 180;
  const h = Math.sin(((b[0] - a[0]) * p) / 2) ** 2 + Math.cos(a[0] * p) * Math.cos(b[0] * p) * Math.sin(((b[1] - a[1]) * p) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(h));
}

export interface PickedSite extends SolarSite {
  /** installed power of the eligible land at KWP_PER_HA (procjena) */
  kwp: number;
  /** annual energy of that plant, MWh (procjena) */
  mwhYear: number;
  inProtected: boolean;
}

export function toPicked(c: SolarCell, fs: SolarFeatureSet, cfg: SolarConfig, inProtected: boolean): PickedSite {
  const site = describeSite(c, fs, cfg);
  const kwp = Math.round(c.eligibleHa * KWP_PER_HA);
  return { ...site, kwp, mwhYear: Math.round((kwp * site.kwhPerKwp) / 1000), inProtected };
}

/** For the whole-country list the three places must be this far apart (straight line), or they would all sit in one valley. */
export const COUNTRY_MIN_GAP_M = 25000;

/** Best n sites among the matching cells, at least `min_gap_rings` rings apart (same rule as topSites in analysis/solar.ts), and at least
 *  COUNTRY_MIN_GAP_M apart when `countrywide` is set. */
export function pickTop(ev: Evaluation, fs: SolarFeatureSet, cfg: SolarConfig, protectedIds: ReadonlySet<string>, n = 3, countrywide = false): PickedSite[] {
  const minM = Math.max(cfg.site_score.min_gap_rings * 1220 * 0.9, countrywide ? COUNTRY_MIN_GAP_M : 0);
  const out: PickedSite[] = [];
  const ll: Array<[number, number]> = [];
  for (const { cell } of ev.matching) {
    if (out.length >= n) break;
    const p = cellToLatLng(cell.id) as [number, number];
    if (ll.some((q) => haversineM(q, p) < minM)) continue;
    ll.push(p);
    out.push(toPicked(cell, fs, cfg, protectedIds.has(cell.id)));
  }
  return out;
}

// ---- protected areas (point in polygon on the hexagon centre) ----

type Ring = number[][];
interface Poly {
  rings: Ring[];
  bbox: [number, number, number, number];
}

function inRing(x: number, y: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function polysFromGeoJSON(fc: { features: Array<{ geometry: { type: string; coordinates: unknown } }> }): Poly[] {
  const polys: Poly[] = [];
  for (const f of fc.features) {
    const g = f.geometry;
    const list = (g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : []) as Ring[][];
    for (const rings of list) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const [x, y] of rings[0]) {
        if (x < x0) x0 = x;
        if (y < y0) y0 = y;
        if (x > x1) x1 = x;
        if (y > y1) y1 = y;
      }
      polys.push({ rings, bbox: [x0, y0, x1, y1] });
    }
  }
  return polys;
}

export function pointInPolys(lon: number, lat: number, polys: Poly[]): boolean {
  for (const p of polys) {
    if (lon < p.bbox[0] || lon > p.bbox[2] || lat < p.bbox[1] || lat > p.bbox[3]) continue;
    if (!inRing(lon, lat, p.rings[0])) continue;
    let hole = false;
    for (let i = 1; i < p.rings.length; i++) if (inRing(lon, lat, p.rings[i])) hole = true;
    if (!hole) return true;
  }
  return false;
}

/** Ids of the hexagons whose centre lies inside any of the polygons. */
export function protectedCellIds(fs: SolarFeatureSet, polys: Poly[]): Set<string> {
  const ids = new Set<string>();
  for (const c of fs.cells) {
    const [lat, lon] = cellToLatLng(c.id) as [number, number];
    if (pointInPolys(lon, lat, polys)) ids.add(c.id);
  }
  return ids;
}

export { haversineM };
