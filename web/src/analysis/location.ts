import { UNITS, cellToLatLng, getHexagonAreaAvg, getHexagonEdgeLengthAvg, gridDisk } from "h3-js";

/**
 * Poslovna lokacija, round 7 method. All the maths of the vector segment lives here (no DOM, no fetch) so it can move to
 * FastAPI later, and the validation script (data-prep/scripts/20_validate_location.ts) runs this same file.
 *
 * Stage A: hard rules from the config remove cells that cannot work (water, no buildings, slope, old town...).
 * Stage B: one measured number per type, with a unit:
 *   huff      customers who would choose the new place (Huff 1963), straight-line distance, reach cut at `reach_m`
 *   reach     customers reachable within 15 minutes of driving (precomputed in Python on the OSM road network)
 *   coverage  children 6-14 who live within `cover_m` of the cell and have no primary school that close today
 * Stage C: the number is compared with the median of existing Montenegrin places of the same type: 50 = that median.
 * Every parameter and its source is in data-prep/config/business_types.json.
 */

export type Model = "huff" | "reach" | "coverage";

export interface BusinessType {
  label: string;
  model: Model;
  /** Huff distance-decay exponent */
  beta?: number;
  /** Huff catchment cut-off, metres, straight line */
  reach_m?: number;
  /** reach model: the minutes shown (15 is measured, 30 is information) */
  minutes?: number[];
  /** coverage model: distance, metres, straight line */
  cover_m?: number;
  min_kids?: number;
  competitors: Record<string, number>;
  rules: string[];
  /** fixed demand weights by component, e.g. {residents: 1} */
  demand?: Record<string, number>;
  /** pairwise comparison of demand components (Saaty) */
  ahp?: { criteria: string[]; matrix: number[][] };
  info_categories?: string[];
  max_res?: 8 | 9;
}

export interface RuleCond { field: string; min?: number; max?: number }
export interface Rule { reason: string; any: RuleCond[] }
export interface DemandComponent { label: string; from: string | string[]; data: string }

export interface LocationConfig {
  categories: Record<string, unknown>;
  demand_components: Record<string, DemandComponent>;
  rules: Record<string, Rule>;
  pharmacy_min_distance: { enabled: boolean; min_m: number; reason: string; note: string };
  business_types: Record<string, BusinessType>;
  sources: Record<string, string>;
}

export interface MuniTotal { pop: number; kids: number; cnt: number[] }

export type RawCell = [string, number, number, number, number[], Array<number | null>];
export interface RawFeatures {
  res: 8 | 9;
  categories: string[];
  fields: string[];
  municipalities: string[];
  slugs: string[];
  muniTotals: MuniTotal[];
  census2023: number[];
  cells: RawCell[];
  names: Record<string, Record<string, string[]>>;
}

export interface FeatureCell {
  id: string;
  muni: number;
  pop: number;
  kids: number;
  cnt: number[];
  f: Array<number | null>;
}

export interface FeatureSet extends Omit<RawFeatures, "cells"> {
  cells: FeatureCell[];
  fieldIndex: Record<string, number>;
}

export type Verdict = "iznad" | "oko" | "ispod";

export interface ScoredCell {
  id: string;
  muni: number;
  /** ids of the hard rules this cell fails; empty when it passes */
  excluded: string[];
  /** the measured number (customers, resident-equivalents or children) */
  value: number;
  /** value / Montenegrin median */
  ratio: number;
  /** 0..100, 50 = Montenegrin median, 100 = twice it or more */
  score: number;
}

export interface ComponentShare { key: string; label: string; data: string; weight: number; value: number }

export interface Breakdown {
  model: Model;
  verdict: Verdict;
  ratio: number;
  benchmark: number;
  /** residents in the Huff reach, reached in 15 min, or children uncovered (by model) */
  residents: number;
  components: ComponentShare[];
  competitors: { count: number; nearestM: number | null; names: string[]; withinM: number };
  facts: {
    land: number; slope: number; driveM: number; mainM: number; schoolM: number; openHa: number; buildings: number;
    reach15: { pop: number; shop: number; food: number } | null;
    reach30: { pop: number; shop: number; food: number } | null;
    kidsInCover: number | null;
  };
  info: Array<{ category: string; count: number; withinM: number }>;
  reachM: number | null;
  mappedPer1000: number;
}

export interface Place extends ScoredCell {
  lat: number;
  lon: number;
  confidence: "niska" | "srednja";
  breakdown: Breakdown;
}

export interface TopResult {
  places: Place[];
  /** no eligible cell reaches 85 % of the Montenegrin median */
  noGood: boolean;
  /** the best eligible cell, also when it is not good enough */
  best: Place | null;
  eligible: number;
}

/** OSM completeness proxy: mapped places (all categories except plain shops) per 1000 residents of the opština. */
export const MIN_MAPPED_PER_1000 = 5;
export const GOOD_RATIO = 0.85;
export const ABOVE_RATIO = 1.15;
const RI: Record<number, number> = { 1: 0, 2: 0, 3: 0.58, 4: 0.9, 5: 1.12, 6: 1.24, 7: 1.32, 8: 1.41, 9: 1.45 };
const REACH_FIELDS: Record<string, string> = { residents: "r15_pop", shops: "r15_shop", food: "r15_food" };

// ------------------------------------------------------------------ basics
export function cellSpacingM(res: number): number {
  return getHexagonEdgeLengthAvg(res, UNITS.m) * Math.sqrt(3);
}

/** Mean distance from the centre of a hexagon to its points (2/3 of the radius of a circle of the same area). */
export function innerDistanceM(res: number): number {
  return (2 / 3) * Math.sqrt(getHexagonAreaAvg(res, UNITS.m2) / Math.PI);
}

export function cellAreaHa(res: number): number {
  return getHexagonAreaAvg(res, UNITS.m2) / 10000;
}

export function decodeFeatures(raw: RawFeatures): FeatureSet {
  const fieldIndex: Record<string, number> = {};
  raw.fields.forEach((k, i) => (fieldIndex[k] = i));
  return { ...raw, fieldIndex, cells: raw.cells.map((r) => ({ id: r[0], muni: r[1], pop: r[2], kids: r[3], cnt: r[4], f: r[5] })) };
}

export function typeOf(cfg: LocationConfig, typeKey: string): BusinessType {
  const t = cfg.business_types[typeKey];
  if (!t) throw new Error(`Unknown business type: ${typeKey}`);
  return t;
}

/** A value of one cell by name: a stored field, pop, kids, or a derived one (lu_settled, open_ha). NaN when unknown. */
export function cellValue(fs: FeatureSet, c: FeatureCell, key: string): number {
  if (key === "pop") return c.pop;
  if (key === "kids") return c.kids;
  if (key === "lu_settled") return cellValue(fs, c, "lu_res") + cellValue(fs, c, "lu_com");
  if (key === "open_ha") return Math.max(0, cellValue(fs, c, "land") - cellValue(fs, c, "tree") - cellValue(fs, c, "built")) * cellAreaHa(fs.res);
  const i = fs.fieldIndex[key];
  const v = i === undefined ? null : c.f[i];
  return v === null || v === undefined ? Number.NaN : v;
}

/** Saaty AHP: principal eigenvector (power iteration) and consistency ratio. */
export function ahpWeights(matrix: number[][]): { weights: number[]; lambdaMax: number; ci: number; cr: number } {
  const n = matrix.length;
  let w = new Array(n).fill(1 / n);
  for (let it = 0; it < 200; it++) {
    const next = matrix.map((row) => row.reduce((s, a, j) => s + a * w[j], 0));
    const sum = next.reduce((s, x) => s + x, 0);
    w = next.map((x) => x / sum);
  }
  const aw = matrix.map((row) => row.reduce((s, a, j) => s + a * w[j], 0));
  const lambdaMax = aw.reduce((s, x, i) => s + x / w[i], 0) / n;
  const ci = n > 1 ? (lambdaMax - n) / (n - 1) : 0;
  const ri = RI[n] ?? 1.45;
  return { weights: w, lambdaMax, ci, cr: ri > 0 ? ci / ri : 0 };
}

/** Demand weights of a type: fixed ones from `demand`, or the AHP eigenvector. */
export function demandWeights(t: BusinessType): Record<string, number> {
  if (t.demand) return { ...t.demand };
  if (t.ahp) {
    const { weights } = ahpWeights(t.ahp.matrix);
    return Object.fromEntries(t.ahp.criteria.map((c, i) => [c, weights[i]]));
  }
  return { residents: 1 };
}

function catIndexes(fs: FeatureSet, from: string | string[]): number[] {
  const list = Array.isArray(from) ? from : [from];
  return list.map((c) => fs.categories.indexOf(c)).filter((i) => i >= 0);
}

function countOf(c: { cnt: number[] }, idx: number[]): number {
  let s = 0;
  for (const i of idx) s += c.cnt[i];
  return s;
}

/** Competitor weight in a cell (A_k in the Huff formula: count x weight per category). */
function competitorWeight(fs: FeatureSet, t: BusinessType, c: FeatureCell): number {
  let a = 0;
  for (const [cat, w] of Object.entries(t.competitors)) {
    const i = fs.categories.indexOf(cat);
    if (i >= 0) a += c.cnt[i] * w;
  }
  return a;
}

// ------------------------------------------------------------------ geometry cache
interface Geo { idx: Map<string, number>; x: Float64Array; y: Float64Array; spacing: number }
const geoCache = new WeakMap<FeatureSet, Geo>();
function geoOf(fs: FeatureSet): Geo {
  let g = geoCache.get(fs);
  if (!g) {
    const n = fs.cells.length;
    const x = new Float64Array(n), y = new Float64Array(n);
    const idx = new Map<string, number>();
    fs.cells.forEach((c, i) => {
      const [la, lo] = cellToLatLng(c.id);
      x[i] = lo * 111320 * Math.cos((42.7 * Math.PI) / 180);
      y[i] = la * 110574;
      idx.set(c.id, i);
    });
    g = { idx, x, y, spacing: cellSpacingM(fs.res) };
    geoCache.set(fs, g);
  }
  return g;
}

function dist(g: Geo, a: number, b: number): number {
  return Math.hypot(g.x[a] - g.x[b], g.y[a] - g.y[b]);
}

/** Indexes of the loaded cells within `radius` metres (centre to centre) of cell i, with their distances. */
function within(fs: FeatureSet, g: Geo, i: number, radius: number): Array<[number, number]> {
  const k = Math.ceil(radius / g.spacing) + 1;
  const out: Array<[number, number]> = [];
  for (const id of gridDisk(fs.cells[i].id, k)) {
    const j = g.idx.get(id);
    if (j === undefined) continue;
    const d = dist(g, i, j);
    if (d <= radius) out.push([j, d]);
  }
  return out;
}

// ------------------------------------------------------------------ stage A: rules
interface RuleCtx { pharmacyCells: number[] }
const ctxCache = new WeakMap<FeatureSet, Map<string, RuleCtx>>();
function ruleCtx(fs: FeatureSet, t: BusinessType, key: string): RuleCtx {
  let m = ctxCache.get(fs);
  if (!m) ctxCache.set(fs, (m = new Map()));
  let c = m.get(key);
  if (!c) {
    const pi = fs.categories.indexOf("pharmacy");
    c = { pharmacyCells: pi >= 0 && "pharmacy" in t.competitors ? fs.cells.flatMap((x, i) => (x.cnt[pi] > 0 ? [i] : [])) : [] };
    m.set(key, c);
  }
  return c;
}

/** Ids of the hard rules a cell fails for a business type (empty = the cell can be scored). */
export function failedRules(fs: FeatureSet, c: FeatureCell, cfg: LocationConfig, typeKey: string): string[] {
  const t = typeOf(cfg, typeKey);
  const out: string[] = [];
  for (const id of t.rules) {
    const r = cfg.rules[id];
    if (!r) throw new Error(`Unknown rule ${id}`);
    const ok = r.any.some((cond) => {
      const v = cellValue(fs, c, cond.field);
      if (Number.isNaN(v)) return false;
      return (cond.min === undefined || v >= cond.min) && (cond.max === undefined || v <= cond.max);
    });
    if (!ok) out.push(id);
  }
  const pd = cfg.pharmacy_min_distance;
  if (pd?.enabled && "pharmacy" in t.competitors) {
    const g = geoOf(fs);
    const i = g.idx.get(c.id)!;
    if (ruleCtx(fs, t, typeKey).pharmacyCells.some((j) => dist(g, i, j) < pd.min_m)) out.push("pharmacy_min_distance");
  }
  return out;
}

// ------------------------------------------------------------------ stage B: huff
interface HuffPrep { t: BusinessType; g: Geo; demand: Float64Array; S: Float64Array; A: Float64Array; R: number; beta: number; d0: number; origins: number[] }
const prepCache = new WeakMap<FeatureSet, Map<string, HuffPrep>>();

/** Demand per cell in resident-equivalents of its opština: P_m x sum_c w_c x X_ci / X_cm. */
export function cellDemand(fs: FeatureSet, cfg: LocationConfig, t: BusinessType, c: FeatureCell): number {
  const w = demandWeights(t);
  let d = 0;
  for (const [comp, wc] of Object.entries(w)) {
    if (wc <= 0) continue;
    if (comp === "residents") { d += wc * c.pop; continue; }
    const def = cfg.demand_components[comp];
    if (!def) continue;
    const idx = catIndexes(fs, def.from);
    const tot = fs.muniTotals[c.muni];
    const xm = countOf(tot, idx);
    if (xm > 0) d += (wc * tot.pop * countOf(c, idx)) / xm;
  }
  return d;
}

function huffPrep(fs: FeatureSet, cfg: LocationConfig, typeKey: string): HuffPrep {
  let m = prepCache.get(fs);
  if (!m) prepCache.set(fs, (m = new Map()));
  const t = typeOf(cfg, typeKey);
  const key = `${typeKey}|${JSON.stringify(t)}|${JSON.stringify(cfg.demand_components)}`;
  let p = m.get(key);
  if (p) return p;
  const g = geoOf(fs);
  const n = fs.cells.length;
  const R = t.reach_m ?? 1600, beta = t.beta ?? 2, d0 = innerDistanceM(fs.res);
  const demand = new Float64Array(n), A = new Float64Array(n), S = new Float64Array(n);
  const origins: number[] = [];
  fs.cells.forEach((c, i) => {
    demand[i] = cellDemand(fs, cfg, t, c);
    if (demand[i] > 0) origins.push(i);
    A[i] = competitorWeight(fs, t, c);
  });
  for (let k = 0; k < n; k++) {
    if (A[k] <= 0) continue;
    for (const [i, d] of within(fs, g, k, R)) S[i] += A[k] * Math.max(d, d0) ** -beta;
  }
  p = { t, g, demand, S, A, R, beta, d0, origins };
  m.set(key, p);
  return p;
}

/** Expected customers of a new place in cell j (A_j = 1, an average competitor). `removeOne` takes one existing place out of j first. */
function huffAt(fs: FeatureSet, p: HuffPrep, j: number, removeOne = false): number {
  let removeW = 0;
  if (removeOne && p.A[j] > 0) {
    // one place of the first competitor category present in the cell
    for (const [cat, w] of Object.entries(p.t.competitors)) {
      const ci = fs.categories.indexOf(cat);
      if (ci >= 0 && fs.cells[j].cnt[ci] > 0) { removeW = w; break; }
    }
  }
  let e = 0;
  for (const [i, d] of within(fs, p.g, j, p.R)) {
    const D = p.demand[i];
    if (D <= 0) continue;
    const f = Math.max(d, p.d0) ** -p.beta;
    let s = p.S[i];
    if (removeW) s = Math.max(0, s - removeW * f);
    e += (D * f) / (f + s);
  }
  return e;
}

/** Huff customers for the given candidate cell ids. */
export function huffValues(fs: FeatureSet, cfg: LocationConfig, typeKey: string, candidates: string[]): Map<string, number> {
  const p = huffPrep(fs, cfg, typeKey);
  const out = new Map<string, number>();
  for (const id of candidates) {
    const j = p.g.idx.get(id);
    if (j !== undefined) out.set(id, huffAt(fs, p, j));
  }
  return out;
}

// ------------------------------------------------------------------ stage B: reach and coverage
function nationalTotals(fs: FeatureSet): MuniTotal {
  const t: MuniTotal = { pop: 0, kids: 0, cnt: fs.categories.map(() => 0) };
  for (const m of fs.muniTotals) {
    t.pop += m.pop;
    t.kids += m.kids;
    m.cnt.forEach((v, i) => (t.cnt[i] += v));
  }
  return t;
}

/** Customers within 15 minutes of driving, in resident-equivalents of Montenegro. */
export function reachValue(fs: FeatureSet, cfg: LocationConfig, t: BusinessType, c: FeatureCell): number {
  const w = demandWeights(t);
  const nat = nationalTotals(fs);
  let v = 0;
  for (const [comp, wc] of Object.entries(w)) {
    const field = REACH_FIELDS[comp];
    if (!field || wc <= 0) continue;
    const r = cellValue(fs, c, field);
    if (Number.isNaN(r)) return 0;
    if (comp === "residents") { v += wc * r; continue; }
    const def = cfg.demand_components[comp];
    const xn = def ? countOf(nat, catIndexes(fs, def.from)) : 0;
    if (xn > 0) v += (wc * nat.pop * r) / xn;
  }
  return v;
}

/** Children 6-14 within `cover_m` of each candidate who have no primary school within `cover_m` today (and are not in `covered`). */
export function coverageGaps(fs: FeatureSet, cfg: LocationConfig, typeKey: string, candidates: string[], covered: Set<number> = new Set()): Map<string, number> {
  const t = typeOf(cfg, typeKey);
  const R = t.cover_m ?? 4000;
  const g = geoOf(fs);
  const out = new Map<string, number>();
  for (const id of candidates) {
    const j = g.idx.get(id);
    if (j === undefined) continue;
    let s = 0;
    for (const [i] of within(fs, g, j, R)) {
      const c = fs.cells[i];
      if (c.kids <= 0 || covered.has(i)) continue;
      const sm = cellValue(fs, c, "school_m");
      if (!Number.isNaN(sm) && sm <= R) continue;
      s += c.kids;
    }
    out.set(id, Math.round(s));
  }
  return out;
}

// ------------------------------------------------------------------ stage C and ranking
export function scoreOf(value: number, benchmark: number): number {
  if (!(benchmark > 0)) return 0;
  return Math.max(0, Math.min(100, Math.round((50 * value) / benchmark)));
}

export function verdictOf(ratio: number): Verdict {
  return ratio >= ABOVE_RATIO ? "iznad" : ratio >= GOOD_RATIO ? "oko" : "ispod";
}

/** Every cell of one opština (or all of them when muni is -1): rules, measured number, score against the Montenegrin median. */
export function scoreMunicipality(fs: FeatureSet, cfg: LocationConfig, typeKey: string, muni: number, benchmark: number): ScoredCell[] {
  const t = typeOf(cfg, typeKey);
  const own = fs.cells.filter((c) => muni < 0 || c.muni === muni);
  const out: ScoredCell[] = [];
  const ok: FeatureCell[] = [];
  for (const c of own) {
    const ex = failedRules(fs, c, cfg, typeKey);
    out.push({ id: c.id, muni: c.muni, excluded: ex, value: 0, ratio: 0, score: 0 });
    if (!ex.length) ok.push(c);
  }
  let values: Map<string, number>;
  if (t.model === "huff") values = huffValues(fs, cfg, typeKey, ok.map((c) => c.id));
  else if (t.model === "coverage") values = coverageGaps(fs, cfg, typeKey, ok.map((c) => c.id));
  else values = new Map(ok.map((c) => [c.id, reachValue(fs, cfg, t, c)]));
  for (const s of out) {
    if (s.excluded.length) continue;
    s.value = values.get(s.id) ?? 0;
    s.ratio = benchmark > 0 ? s.value / benchmark : 0;
    s.score = scoreOf(s.value, benchmark);
  }
  return out;
}

/** The best `n` places at least two cells apart (coverage: greedy, children counted once), or an honest "nothing good". */
export function topPlaces(scored: ScoredCell[], fs: FeatureSet, cfg: LocationConfig, typeKey: string, benchmark: number, n = 3): TopResult {
  const t = typeOf(cfg, typeKey);
  const g = geoOf(fs);
  const eligible = scored.filter((s) => !s.excluded.length && s.value > 0);
  const sorted = [...eligible].sort((a, b) => b.value - a.value);
  const best = sorted[0] ? describe(sorted[0], fs, cfg, typeKey, benchmark) : null;
  if (!best || best.ratio < GOOD_RATIO) return { places: [], noGood: true, best, eligible: eligible.length };
  const picked: Place[] = [];
  if (t.model === "coverage") {
    const covered = new Set<number>();
    const R = t.cover_m ?? 4000;
    let pool = eligible.map((s) => s.id);
    for (let k = 0; k < n; k++) {
      const gaps = coverageGaps(fs, cfg, typeKey, pool, covered);
      let top: string | null = null, v = 0;
      for (const [id, x] of gaps) if (x > v) { v = x; top = id; }
      if (!top || v < (t.min_kids ?? 1)) break;
      const s = { ...scored.find((x) => x.id === top)!, value: v, ratio: v / benchmark, score: scoreOf(v, benchmark) };
      if (k > 0 && s.ratio < GOOD_RATIO) break;
      picked.push(describe(s, fs, cfg, typeKey, benchmark));
      for (const [i] of within(fs, g, g.idx.get(top)!, R)) covered.add(i);
      pool = pool.filter((id) => id !== top);
    }
  } else {
    const minM = 2 * g.spacing * 0.9;
    for (const s of sorted) {
      if (picked.length >= n || s.ratio < GOOD_RATIO) break;
      const j = g.idx.get(s.id)!;
      if (picked.some((p) => dist(g, g.idx.get(p.id)!, j) < minM)) continue;
      picked.push(describe(s, fs, cfg, typeKey, benchmark));
    }
  }
  return { places: picked, noGood: picked.length === 0, best, eligible: eligible.length };
}

/** Full explanation of one cell, for the result list and the click card. */
export function describe(s: ScoredCell, fs: FeatureSet, cfg: LocationConfig, typeKey: string, benchmark: number): Place {
  const t = typeOf(cfg, typeKey);
  const g = geoOf(fs);
  const j = g.idx.get(s.id)!;
  const c = fs.cells[j];
  const [lat, lon] = cellToLatLng(s.id);
  const v = (k: string) => cellValue(fs, c, k);
  const radius = t.model === "huff" ? (t.reach_m ?? 1600) : t.model === "coverage" ? (t.cover_m ?? 4000) : 2000;
  const near = within(fs, g, j, radius);

  // residents and demand components inside the reach
  let residents = 0;
  const w = demandWeights(t);
  const comp: ComponentShare[] = Object.entries(w).map(([key, weight]) => {
    const def = cfg.demand_components[key];
    return { key, label: def?.label ?? key, data: def?.data ?? "", weight, value: 0 };
  });
  for (const [i] of near) {
    const x = fs.cells[i];
    residents += x.pop;
    for (const cs of comp) {
      if (cs.key === "residents") cs.value += x.pop;
      else { const def = cfg.demand_components[cs.key]; if (def) cs.value += countOf(x, catIndexes(fs, def.from)); }
    }
  }
  if (t.model === "reach") {
    residents = v("r15_pop") || 0;
    for (const cs of comp) cs.value = v(REACH_FIELDS[cs.key] ?? "") || 0;
  }

  // competitors in the reach (reach model: within 2 km)
  let count = 0, nearest: number | null = null;
  const names: string[] = [];
  for (const [i, d] of near) {
    const x = fs.cells[i];
    let here = 0;
    for (const cat of Object.keys(t.competitors)) {
      const ci = fs.categories.indexOf(cat);
      if (ci < 0 || x.cnt[ci] === 0) continue;
      here += x.cnt[ci];
      for (const nm of fs.names[x.id]?.[cat] ?? []) if (names.length < 5 && !names.includes(nm)) names.push(nm);
    }
    if (here > 0) {
      count += here;
      if (nearest === null || d < nearest) nearest = d;
    }
  }
  const info = (t.info_categories ?? []).map((category) => {
    const ci = fs.categories.indexOf(category);
    let n = 0;
    for (const [i, d] of near) if (d <= 300 + g.spacing / 2 && ci >= 0) n += fs.cells[i].cnt[ci];
    return { category, count: n, withinM: 300 };
  });
  let kidsInCover: number | null = null;
  if (t.model === "coverage") kidsInCover = Math.round(near.reduce((a, [i]) => a + fs.cells[i].kids, 0));

  const tot = fs.muniTotals[c.muni];
  const shopI = fs.categories.indexOf("shop_any");
  const mapped = tot ? tot.cnt.reduce((a, x, i) => a + (i === shopI ? 0 : x), 0) : 0;
  const per1000 = tot && tot.pop > 0 ? mapped / (tot.pop / 1000) : 0;
  const reach = (p: string) => ({ pop: v(`${p}_pop`) || 0, shop: v(`${p}_shop`) || 0, food: v(`${p}_food`) || 0 });
  const ratio = benchmark > 0 ? s.value / benchmark : 0;
  return {
    ...s,
    lat, lon,
    confidence: per1000 < MIN_MAPPED_PER_1000 ? "niska" : "srednja",
    breakdown: {
      model: t.model,
      verdict: verdictOf(ratio),
      ratio,
      benchmark,
      residents: Math.round(residents),
      components: comp,
      competitors: { count, nearestM: nearest === null ? null : Math.round(nearest), names, withinM: radius },
      facts: {
        land: v("land"), slope: v("slope"), driveM: v("drive_m"), mainM: v("main_m"), schoolM: v("school_m"), openHa: v("open_ha"), buildings: v("bld"),
        reach15: t.model === "reach" ? reach("r15") : null,
        reach30: t.model === "reach" ? reach("r30") : null,
        kidsInCover,
      },
      info,
      reachM: t.model === "reach" ? null : radius,
      mappedPer1000: Math.round(per1000 * 10) / 10,
    },
  };
}

// ------------------------------------------------------------------ validation
export interface LooPlace { id: string; value: number; percentile: number; excluded: boolean }
export interface LooResult { places: LooPlace[]; hitRate: number; meanPercentile: number; eligible: number }

/**
 * Leave-one-out check: every existing place of the type in the opština is taken out of the competitors, its cell is measured
 * as if the place were new, and we record where that number ranks among all eligible cells of the opština (computed with all
 * places present). Hit = top 20 % (chance = 20 %). A place in a cell the rules exclude counts as a miss.
 * The mean percentile equals the AUC against a random eligible cell.
 */
export function leaveOneOut(fs: FeatureSet, cfg: LocationConfig, typeKey: string, muni: number): LooResult {
  const t = typeOf(cfg, typeKey);
  if (t.model === "coverage") throw new Error("leaveOneOut does not apply to the coverage model");
  const scored = scoreMunicipality(fs, cfg, typeKey, muni, 1);
  const values = scored.filter((s) => !s.excluded.length).map((s) => s.value).sort((a, b) => a - b);
  const g = geoOf(fs);
  const p = t.model === "huff" ? huffPrep(fs, cfg, typeKey) : null;
  const places: LooPlace[] = [];
  const rank = (v: number) => {
    let lo = 0, hi = values.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (values[mid] < v) lo = mid + 1; else hi = mid; }
    return values.length ? lo / values.length : 0;
  };
  for (const s of scored) {
    const j = g.idx.get(s.id)!;
    const c = fs.cells[j];
    const n = Object.keys(t.competitors).reduce((a, cat) => a + (c.cnt[fs.categories.indexOf(cat)] ?? 0), 0);
    if (n <= 0) continue;
    const excluded = s.excluded.length > 0;
    const value = p ? huffAt(fs, p, j, true) : s.value;
    const percentile = excluded ? 0 : rank(value);
    for (let k = 0; k < n; k++) places.push({ id: s.id, value, percentile, excluded });
  }
  const hits = places.filter((x) => !x.excluded && x.percentile >= 0.8).length;
  return {
    places,
    hitRate: places.length ? hits / places.length : 0,
    meanPercentile: places.length ? places.reduce((a, x) => a + x.percentile, 0) / places.length : 0,
    eligible: values.length,
  };
}
