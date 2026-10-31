import { UNITS, cellToLatLng, getHexagonEdgeLengthAvg, gridDiskDistances } from "h3-js";

/**
 * Poslovna lokacija: demand minus competitors on an H3 grid.
 * All the maths of the vector segment lives here (no DOM, no fetch) so it can move to FastAPI later.
 * Weights come from the config (privremene tezine, ceka potvrdu). Distances are straight-line.
 */

export interface BusinessType {
  label: string;
  radius_m: number;
  lambda: number;
  pop: number;
  attractors: Record<string, number>;
  competitors: Record<string, number>;
  road_bonus?: number;
  /** Highest resolution worth using (a 4 km catchment is too slow at res 9). */
  max_res?: 8 | 9;
}

export interface LocationConfig {
  categories: Record<string, unknown>;
  business_types: Record<string, BusinessType>;
}

export interface FeatureCell {
  id: string;
  muni: number;
  pop: number;
  cnt: number[];
  roadKm: number;
}

export interface FeatureSet {
  res: 8 | 9;
  categories: string[];
  municipalities: string[];
  cells: FeatureCell[];
  names: Record<string, Record<string, string[]>>;
}

export interface ScoredCell {
  id: string;
  muni: number;
  /** demand scaled 0..1 by the municipality maximum */
  demand: number;
  /** competition scaled 0..1 by the municipality maximum */
  competition: number;
  demandRaw: number;
  competitionRaw: number;
  /** 0..100: 100 x (demand - lambda x competition), clipped */
  score: number;
}

export type Confidence = "niska" | "srednja";

export interface Breakdown {
  peopleInCatchment: number;
  attractors: Array<{ category: string; count: number; names: string[] }>;
  competitors: { count: number; names: string[]; nearestM: number | null };
  demand: number;
  competition: number;
  lambda: number;
  radius_m: number;
  mappedPer1000: number;
}

export interface Place extends ScoredCell {
  lat: number;
  lon: number;
  confidence: Confidence;
  breakdown: Breakdown;
}

/**
 * OSM completeness proxy: mapped places (every category except plain shops) per 1000 residents of the municipality.
 * Below this the map is too thin to trust (v1 guess, read off the 23 opstine: Danilovgrad 3.3, Rozaje 4.0, Niksic 4.8, Podgorica 8.0).
 */
export const MIN_MAPPED_PER_1000 = 5;
/** Main-road length in a cell that earns the full road bonus (km), by resolution. */
const ROAD_KM_FULL: Record<number, number> = { 8: 1, 9: 0.3 };

/** Distance between neighbouring cell centres in metres. */
export function cellSpacingM(res: number): number {
  return getHexagonEdgeLengthAvg(res, UNITS.m) * Math.sqrt(3);
}

/** How many rings of hexagons make up a catchment of the given radius. */
export function catchmentRings(radius_m: number, res: number): number {
  return Math.round(radius_m / cellSpacingM(res));
}

function haversineM(a: [number, number], b: [number, number]): number {
  const p = Math.PI / 180;
  const h = Math.sin(((b[0] - a[0]) * p) / 2) ** 2 + Math.cos(a[0] * p) * Math.cos(b[0] * p) * Math.sin(((b[1] - a[1]) * p) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(h));
}

function typeOf(cfg: LocationConfig, typeKey: string): BusinessType {
  const t = cfg.business_types[typeKey];
  if (!t) throw new Error(`Unknown business type: ${typeKey}`);
  return t;
}

/** Value of one cell as demand (people-equivalents) and as competition (weighted places). */
function cellValues(c: FeatureCell, fs: FeatureSet, t: BusinessType): { d: number; u: number } {
  let d = c.pop * t.pop;
  for (const [cat, eq] of Object.entries(t.attractors)) {
    const i = fs.categories.indexOf(cat);
    if (i >= 0) d += c.cnt[i] * eq;
  }
  let u = 0;
  for (const [cat, w] of Object.entries(t.competitors)) {
    const i = fs.categories.indexOf(cat);
    if (i >= 0) u += c.cnt[i] * w;
  }
  return { d, u };
}

/** Score every inhabited cell of one municipality for one business type. */
export function scoreMunicipality(fs: FeatureSet, cfg: LocationConfig, typeKey: string, muni: number): ScoredCell[] {
  const t = typeOf(cfg, typeKey);
  const k = catchmentRings(t.radius_m, fs.res);
  const byId = new Map<string, FeatureCell>();
  const vals = new Map<string, { d: number; u: number }>();
  for (const c of fs.cells) {
    byId.set(c.id, c);
    vals.set(c.id, cellValues(c, fs, t));
  }
  const roadFull = ROAD_KM_FULL[fs.res] ?? 1;
  const out: ScoredCell[] = [];
  for (const c of fs.cells) {
    if (c.muni !== muni) continue;
    if (c.pop <= 0 && c.cnt.every((n) => n === 0)) continue;
    let dem = 0;
    let comp = 0;
    const rings = gridDiskDistances(c.id, k);
    for (let d = 0; d < rings.length; d++) {
      const w = 1 - d / (k + 1);
      for (const id of rings[d]) {
        const v = vals.get(id);
        if (!v) continue;
        dem += w * v.d;
        comp += w * v.u;
      }
    }
    if (t.road_bonus) dem *= 1 + t.road_bonus * Math.min(1, c.roadKm / roadFull);
    out.push({ id: c.id, muni, demand: 0, competition: 0, demandRaw: dem, competitionRaw: comp, score: 0 });
  }
  const dMax = Math.max(0, ...out.map((s) => s.demandRaw));
  const cMax = Math.max(0, ...out.map((s) => s.competitionRaw));
  for (const s of out) {
    s.demand = dMax > 0 ? s.demandRaw / dMax : 0;
    s.competition = cMax > 0 ? s.competitionRaw / cMax : 0;
    s.score = Math.max(0, Math.min(100, Math.round(100 * (s.demand - t.lambda * s.competition))));
  }
  return out;
}

/** The best `n` places, at least two rings apart, each with a breakdown. */
export function topPlaces(scored: ScoredCell[], fs: FeatureSet, cfg: LocationConfig, typeKey: string, n = 3): Place[] {
  const t = typeOf(cfg, typeKey);
  const k = catchmentRings(t.radius_m, fs.res);
  const minM = 2 * cellSpacingM(fs.res) * 0.9;
  const byId = new Map(fs.cells.map((c) => [c.id, c]));
  const picked: Place[] = [];
  const sorted = [...scored].sort((a, b) => b.score - a.score || b.demandRaw - a.demandRaw);
  for (const s of sorted) {
    if (picked.length >= n) break;
    const ll = cellToLatLng(s.id) as [number, number];
    if (picked.some((p) => haversineM([p.lat, p.lon], ll) < minM)) continue;
    picked.push(describe(s, ll, byId, fs, t, k));
  }
  return picked;
}

function describe(s: ScoredCell, ll: [number, number], byId: Map<string, FeatureCell>, fs: FeatureSet, t: BusinessType, k: number): Place {
  let people = 0;
  const attr = new Map<string, { count: number; names: string[] }>();
  let compCount = 0;
  const compNames: string[] = [];
  let nearest: number | null = null;
  for (const ring of gridDiskDistances(s.id, k)) {
    for (const id of ring) {
      const c = byId.get(id);
      if (!c) continue;
      people += c.pop;
      for (const cat of Object.keys(t.attractors)) {
        const i = fs.categories.indexOf(cat);
        if (i < 0 || c.cnt[i] === 0) continue;
        const e = attr.get(cat) ?? { count: 0, names: [] };
        e.count += c.cnt[i];
        for (const nm of fs.names[id]?.[cat] ?? []) if (e.names.length < 5 && !e.names.includes(nm)) e.names.push(nm);
        attr.set(cat, e);
      }
      let here = 0;
      for (const cat of Object.keys(t.competitors)) {
        const i = fs.categories.indexOf(cat);
        if (i < 0 || c.cnt[i] === 0) continue;
        here += c.cnt[i];
        for (const nm of fs.names[id]?.[cat] ?? []) if (compNames.length < 5 && !compNames.includes(nm)) compNames.push(nm);
      }
      if (here > 0) {
        compCount += here;
        const dist = id === s.id ? 0 : haversineM(ll, cellToLatLng(id) as [number, number]);
        if (nearest === null || dist < nearest) nearest = dist;
      }
    }
  }
  const counted = fs.categories.map((cat, i) => (cat === "shop_any" ? -1 : i)).filter((i) => i >= 0);
  let mapped = 0;
  let pop = 0;
  for (const c of fs.cells) {
    if (c.muni !== s.muni) continue;
    pop += c.pop;
    for (const i of counted) mapped += c.cnt[i];
  }
  const per1000 = pop > 0 ? mapped / (pop / 1000) : 0;
  return {
    ...s,
    lat: ll[0],
    lon: ll[1],
    confidence: per1000 < MIN_MAPPED_PER_1000 ? "niska" : "srednja",
    breakdown: {
      peopleInCatchment: Math.round(people),
      attractors: [...attr.entries()].map(([category, v]) => ({ category, ...v })),
      competitors: { count: compCount, names: compNames, nearestM: nearest === null ? null : Math.round(nearest) },
      demand: s.demand,
      competition: s.competition,
      lambda: t.lambda,
      radius_m: t.radius_m,
      mappedPer1000: Math.round(per1000 * 10) / 10,
    },
  };
}
