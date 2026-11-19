import { UNITS, cellToLatLng, getHexagonAreaAvg, getHexagonEdgeLengthAvg, gridDisk, latLngToCell } from "h3-js";

/**
 * Poslovna lokacija, round 9 method (2026-11-18). All the maths of the vector segment lives here (no DOM, no fetch) so it can
 * move to FastAPI later, and the validation script (data-prep/scripts/20_validate_location.ts) runs this same file.
 *
 * Stage A: hard rules from the config remove cells that cannot work (water, no buildings, slope...), plus cells with fewer
 *          than `min_demand` residents (children for škola) in reach, so empty land never ranks first.
 * Stage B: one plain number per type, with a unit:
 *   e2sfca   apoteka, pošta, škola: ranked by the enhanced two-step floating catchment area method (Luo and Qi 2009) with
 *            distance-zone weights, supply = OSM plus official lists (supply.json); shown as residents (children) per place in reach
 *   density  kafić, restoran, market: residents within `reach_m` per existing place (demo, no money claims)
 * Stage C: rank inside the opština: score = percentile (0..100) among the eligible cells of the same opština and type. It can
 *          never saturate: only one cell is the best. Ranking is switched off when OSM holds too little of the official list.
 * Every parameter and its source is in data-prep/config/business_types.json.
 */

export type Model = "e2sfca" | "density" | "presence";

export interface BusinessType {
  label: string;
  model: Model;
  /** e2sfca catchment or density circle, metres, straight line */
  reach_m: number;
  /** who needs the place: residents or children 6-14 (default residents) */
  demand?: "pop" | "kids";
  /** a cell is ranked only with at least this many residents (children) within reach_m */
  min_demand: number;
  /** supply (e2sfca) or competitors (density): category -> places per mapped point */
  competitors: Record<string, number>;
  rules: string[];
  /** category in supply.json whose completeness gates the ranking; none = no official list exists */
  official?: string;
  /** E2SFCA zone weights for this type; default = config `zone_weights` */
  zone_weights?: number[];
  info_categories?: string[];
  max_res?: 8 | 9;
}

export interface RuleCond { field: string; min?: number; max?: number }
export interface Rule { reason: string; any: RuleCond[] }

export type PointRow = [number, number, string | null];
export interface Completeness { osm: number; official: number; share: number | null; basis: string; extra?: number }
/** supply.json: official supply points added to OSM, and how much of each official list OSM holds per opština. */
export interface Supply {
  built: string;
  sources: Record<string, string>;
  extra: Record<string, PointRow[]>;
  completeness: Record<string, Record<string, Completeness>>;
}

export interface LocationConfig {
  categories: Record<string, unknown>;
  rules: Record<string, Rule>;
  pharmacy_min_distance: { enabled: boolean; min_m: number; reason: string; note: string };
  /** E2SFCA weights of the three distance zones (each one third of reach_m), nearest first */
  zone_weights: number[];
  /** completeness gates: share >= medium gives "srednja", >= min gives "niska", below min the ranking is off */
  completeness: { medium: number; min: number };
  business_types: Record<string, BusinessType>;
  sources: Record<string, string>;
  supply?: Supply;
  /** fitted presence model (presence.json, written by the validation script) */
  presence?: PresenceModel;
}

/** streets_r8.json / streets_r9/<slug>.json: street-network centrality and footfall points per cell (26_build_location_streets.py) */
export interface Streets { fields: string[]; cells: Record<string, number[]> }
/** Logistic presence model per type: x standardised with the training mean and sd, value = b0 + sum coef * z. */
export interface PresenceFit { mean: number[]; sd: number[]; coef: number[]; b0: number }
export interface PresenceModel { built: string; features: string[]; types: Record<string, PresenceFit> }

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

export interface ScoredCell {
  id: string;
  muni: number;
  /** ids of the rules this cell fails; empty when it is ranked */
  excluded: string[];
  /** the ranked number: e2sfca residents per place if one more opened here; density residents per place plus one */
  value: number;
  /** percentile inside the opština, 0..100 (100 = better than every other eligible cell) */
  score: number;
  /** residents (children) within reach_m per existing place within reach_m, plain counts; null when no place is in reach */
  perPlace: number | null;
  /** residents (children) within reach_m, plain count */
  people: number;
  /** existing places within reach_m, plain count */
  places: number;
}

export type Band = "top" | "mid" | "low";
export type Confidence = "srednja" | "niska" | "iskljuceno";

export interface Breakdown {
  model: Model;
  band: Band;
  reachM: number;
  demand: "pop" | "kids";
  /** official: the count includes points from an official list (supply.json `extra`), not only OSM */
  competitors: { count: number; nearestM: number | null; names: string[]; withinM: number; official: boolean };
  facts: { land: number; slope: number; driveM: number; mainM: number; schoolM: number; openHa: number; buildings: number };
  info: Array<{ category: string; count: number; withinM: number }>;
  /** presence model only: the factors that lift this cell most above the average ranked cell (coef x standardised value) */
  drivers?: Array<{ feature: string; effect: number; value: number }>;
}

export interface Place extends ScoredCell {
  lat: number;
  lon: number;
  confidence: Confidence;
  /** share of the official list that OSM holds in this opština, null when no official list exists */
  share: number | null;
  breakdown: Breakdown;
}

export interface TopResult {
  places: Place[];
  /** nothing to rank: every cell is excluded (or the ranking is off, see `confidence`) */
  noGood: boolean;
  eligible: number;
  /** median residents (children) per place over the ranked cells of the opština, null when none has a place in reach */
  typical: number | null;
  confidence: Confidence;
  /** share of the official list that OSM holds here, null when no official list exists */
  share: number | null;
}

export const FEW_PEOPLE = "few_people";
export const INCOMPLETE = "incomplete_supply";
/** top 10 % of the opština, the next 30 %, the rest */
export const BAND_EDGES = { top: 90, mid: 60 };
export const BASELINE_REACH_M = 1600;

// ------------------------------------------------------------------ basics
export function cellSpacingM(res: number): number {
  return getHexagonEdgeLengthAvg(res, UNITS.m) * Math.sqrt(3);
}

export function cellAreaHa(res: number): number {
  return getHexagonAreaAvg(res, UNITS.m2) / 10000;
}

export function decodeFeatures(raw: RawFeatures): FeatureSet {
  const fieldIndex: Record<string, number> = {};
  raw.fields.forEach((k, i) => (fieldIndex[k] = i));
  return { ...raw, fieldIndex, cells: raw.cells.map((r) => ({ id: r[0], muni: r[1], pop: r[2], kids: r[3], cnt: r[4], f: r[5] })) };
}

/** Adds the official supply points (supply.json `extra`) to the cell counts. Points outside the loaded cells are skipped. */
export function addSupply(fs: FeatureSet, supply: Supply | null | undefined): FeatureSet {
  if (!supply) return fs;
  const byId = new Map(fs.cells.map((c, i) => [c.id, i]));
  const cells = [...fs.cells];
  const names = { ...fs.names };
  for (const [cat, rows] of Object.entries(supply.extra)) {
    const ci = fs.categories.indexOf(cat);
    if (ci < 0) continue;
    for (const [lon, lat, name] of rows) {
      const id = latLngToCell(lat, lon, fs.res);
      const i = byId.get(id);
      if (i === undefined) continue;
      const cnt = [...cells[i].cnt];
      cnt[ci] += 1;
      cells[i] = { ...cells[i], cnt };
      if (name) names[id] = { ...names[id], [cat]: [...(names[id]?.[cat] ?? []), name] };
    }
  }
  return { ...fs, cells, names };
}

/** Appends the street-network fields (streets_*.json) to every cell; a cell missing from the file gets nulls (read as 0). */
export function addStreets(fs: FeatureSet, streets: Streets | null | undefined): FeatureSet {
  if (!streets) return fs;
  const fields = [...fs.fields, ...streets.fields];
  const fieldIndex: Record<string, number> = {};
  fields.forEach((k, i) => (fieldIndex[k] = i));
  const blank = streets.fields.map(() => null);
  return { ...fs, fields, fieldIndex, cells: fs.cells.map((c) => ({ ...c, f: [...c.f, ...(streets.cells[c.id] ?? blank)] })) };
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

/** Places of the type in a cell (count x weight per category). */
function supplyOf(fs: FeatureSet, t: BusinessType, c: FeatureCell): number {
  let a = 0;
  for (const [cat, w] of Object.entries(t.competitors)) {
    const i = fs.categories.indexOf(cat);
    if (i >= 0) a += c.cnt[i] * w;
  }
  return a;
}

const demandOf = (t: BusinessType, c: FeatureCell): number => (t.demand === "kids" ? c.kids : c.pop);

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
const pharmacyCache = new WeakMap<FeatureSet, number[]>();

/** Ids of the hard rules a cell fails for a business type (empty = the cell can be measured). */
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
    let cells = pharmacyCache.get(fs);
    if (!cells) {
      const pi = fs.categories.indexOf("pharmacy");
      pharmacyCache.set(fs, (cells = fs.cells.flatMap((x, i) => (x.cnt[pi] > 0 ? [i] : []))));
    }
    const i = g.idx.get(c.id)!;
    if (cells.some((j) => dist(g, i, j) < pd.min_m)) out.push("pharmacy_min_distance");
  }
  return out;
}

// ------------------------------------------------------------------ stage B
/**
 * Distance weight of the enhanced 2SFCA (Luo and Qi 2009): the catchment is split into three equal zones with fixed weights
 * (config `zone_weights`); beyond the catchment the weight is 0.
 */
export function zoneWeight(d: number, reach: number, weights: number[]): number {
  if (d > reach) return 0;
  const z = Math.min(weights.length - 1, Math.floor((d / reach) * weights.length));
  return weights[z];
}

interface Prep {
  t: BusinessType;
  g: Geo;
  w: (d: number) => number;
  /** demand (residents or children) per cell */
  P: Float64Array;
  /** places per cell */
  S: Float64Array;
  /** step 1 denominator of each supply cell: distance-weighted demand around it */
  den: Float64Array;
  /** step 2: places per resident reachable from each cell (E2SFCA accessibility) */
  A: Float64Array;
  /** presence model of the type, when presence.json is loaded */
  fit?: PresenceFit;
}
const prepCache = new WeakMap<FeatureSet, Map<string, Prep>>();

function prep(fs: FeatureSet, cfg: LocationConfig, typeKey: string): Prep {
  let m = prepCache.get(fs);
  if (!m) prepCache.set(fs, (m = new Map()));
  const t = typeOf(cfg, typeKey);
  const weights = t.zone_weights ?? cfg.zone_weights;
  const fit = t.model === "presence" ? cfg.presence?.types[typeKey] : undefined;
  const key = `${typeKey}|${JSON.stringify(t)}|${weights.join(",")}|${cfg.presence?.built ?? ""}`;
  let p = m.get(key);
  if (p) return p;
  const g = geoOf(fs);
  const n = fs.cells.length;
  const R = t.reach_m;
  const w = (d: number) => zoneWeight(d, R, weights);
  const P = new Float64Array(n), S = new Float64Array(n), den = new Float64Array(n), A = new Float64Array(n);
  fs.cells.forEach((c, i) => {
    P[i] = demandOf(t, c);
    S[i] = supplyOf(fs, t, c);
  });
  if (t.model === "e2sfca") {
    for (let j = 0; j < n; j++) {
      if (S[j] <= 0) continue;
      const near = within(fs, g, j, R);
      for (const [k, d] of near) den[j] += P[k] * w(d);
      if (den[j] <= 0) continue;
      const Rj = S[j] / den[j];
      for (const [k, d] of near) A[k] += Rj * w(d);
    }
  }
  p = { t, g, w, P, S, den, A, fit };
  m.set(key, p);
  return p;
}

interface Measure { value: number; perPlace: number | null; people: number; places: number }

/** The number of one cell j. `removeOne` takes one existing place out of j first (leave-one-out). */
function measure(fs: FeatureSet, p: Prep, j: number, removeOne = false): Measure {
  const near = within(fs, p.g, j, p.t.reach_m);
  let people = 0, places = 0;
  for (const [k] of near) { people += p.P[k]; places += p.S[k]; }
  // one place = the weight of its category; take out the first competitor category present in j
  const cell = fs.cells[j];
  const one = Object.entries(p.t.competitors).find(([cat]) => (cell.cnt[fs.categories.indexOf(cat)] ?? 0) >= 1)?.[1] ?? 0;
  const drop = removeOne ? one : 0;
  places -= drop;
  if (p.t.model === "presence") {
    // without presence.json every cell ties (the page then shows the type without a ranking)
    const value = p.fit ? presenceParts(p.fit, presenceVector(fs, p.t, j)).value : 0;
    return { value, perPlace: places > 0 ? people / places : null, people, places };
  }
  if (p.t.model === "density") {
    return { value: people / (places + 1), perPlace: places > 0 ? people / places : null, people, places };
  }
  // e2sfca: D = weighted demand around j, E = places already serving it (sum of P * w * A); a new place would share D with E
  let D = 0, E = 0, cross = 0;
  for (const [k, d] of near) {
    const wd = p.w(d);
    D += p.P[k] * wd;
    E += p.P[k] * wd * p.A[k];
    cross += p.P[k] * wd * wd;
  }
  // `drop` places less in j lower A_k by drop * w(d_kj) / den_j around j
  if (drop && p.den[j] > 0) E -= (drop * cross) / p.den[j];
  // shown number = plain people / places in reach: 1 / A_j explodes where only a far, low-weight place is in reach
  return { value: D / (1 + Math.max(0, E)), perPlace: places > 0 ? people / places : null, people, places };
}

/** The E2SFCA number of one cell split into its three distance zones, for the worked example on racun.html. */
export function e2sfcaParts(fs: FeatureSet, cfg: LocationConfig, typeKey: string, id: string): { zones: { people: number; weight: number; places: number }[]; D: number; E: number; value: number } {
  const p = prep(fs, cfg, typeKey);
  const j = p.g.idx.get(id);
  if (j === undefined || p.t.model !== "e2sfca") throw new Error(`No E2SFCA cell ${id}`);
  const weights = p.t.zone_weights ?? cfg.zone_weights;
  const zones = weights.map((weight) => ({ people: 0, weight, places: 0 }));
  let D = 0, E = 0;
  for (const [k, d] of within(fs, p.g, j, p.t.reach_m)) {
    const z = zones[Math.min(weights.length - 1, Math.floor((d / p.t.reach_m) * weights.length))];
    z.people += p.P[k];
    z.places += p.S[k];
    D += p.P[k] * p.w(d);
    E += p.P[k] * p.w(d) * p.A[k];
  }
  return { zones, D, E, value: D / (1 + Math.max(0, E)) };
}

/** Residents within 1.6 km, nothing else: the baseline every model must beat in the validation. */
export function baselineValue(fs: FeatureSet, id: string): number {
  const g = geoOf(fs);
  const j = g.idx.get(id);
  if (j === undefined) return 0;
  let s = 0;
  for (const [k] of within(fs, g, j, BASELINE_REACH_M)) s += fs.cells[k].pop;
  return s;
}

/** Mapped buildings (OSM) within `radius` metres: the second baseline of the validation, a real count instead of a modelled one. */
export function buildingsWithin(fs: FeatureSet, id: string, radius: number): number {
  const g = geoOf(fs);
  const j = g.idx.get(id);
  if (j === undefined) return 0;
  let s = 0;
  for (const [k] of within(fs, g, j, radius)) s += num(cellValue(fs, fs.cells[k], "bld"));
  return s;
}

// ------------------------------------------------------------------ presence model (kafić, restoran, market)
/**
 * Where do places of this type already stand, and which cells look like those places? Features are real mapped objects
 * (OSM buildings, streets, POIs), not the modelled population. The same-type places are never a feature (that would be
 * circular), so a cell is not rewarded for being empty and not punished for having competitors: cafés cluster on purpose.
 * Fitted per type by logistic regression (presence = cell with at least one place) in data-prep/scripts/20_validate_location.ts,
 * checked by leave-one-opština-out cross-validation against two baselines, and stored in presence.json.
 */
export const PRESENCE_FEATURES = [
  "bld400", "bld1600", "reach800", "btw1200", "centre_m", "main_street", "lodging800", "transit400", "work400", "edu800",
  "attraction800", "other400", "parking", "marketplace", "slope",
] as const;
/** features stored as log(1 + x); the breakdown shows them back as plain counts or metres */
const LOGGED = new Set(["bld400", "bld1600", "reach800", "btw1200", "centre_m", "lodging800", "transit400", "work400", "edu800", "attraction800", "other400", "parking", "marketplace"]);
/** complementary businesses: other food places and shops; shop_any holds supermarkets, so a market never counts itself */
const OTHER_PLACES = ["cafe", "restaurant", "shop_any"];
const num = (v: number) => (Number.isFinite(v) ? v : 0);

const centreCache = new WeakMap<FeatureSet, Map<number, number>>();
/** The town centre of an opština: its cell with the most mapped buildings within 800 m. */
function centreOf(fs: FeatureSet, g: Geo, muni: number): number {
  let m = centreCache.get(fs);
  if (!m) centreCache.set(fs, (m = new Map()));
  let best = m.get(muni);
  if (best === undefined) {
    let top = -1;
    best = -1;
    fs.cells.forEach((c, i) => {
      if (c.muni !== muni) return;
      let s = 0;
      for (const [k] of within(fs, g, i, 800)) s += num(cellValue(fs, fs.cells[k], "bld"));
      if (s > top) { top = s; best = i; }
    });
    m.set(muni, best);
  }
  return best;
}

/** The raw feature vector of cell j for one type, in PRESENCE_FEATURES order. */
export function presenceVector(fs: FeatureSet, t: BusinessType, j: number): number[] {
  const g = geoOf(fs);
  const c = fs.cells[j];
  const cat = (k: string) => fs.categories.indexOf(k);
  const others = OTHER_PLACES.filter((k) => !(k in t.competitors) && !(k === "shop_any" && "supermarket" in t.competitors)).map(cat);
  const [lod, tr, wk, sc, un, at] = ["lodging", "transit", "workplace", "school", "university", "attraction"].map(cat);
  const s = { bld400: 0, bld1600: 0, lod: 0, tr: 0, wk: 0, edu: 0, at: 0, oth: 0 };
  for (const [k, d] of within(fs, g, j, 1600)) {
    const x = fs.cells[k];
    const b = num(cellValue(fs, x, "bld"));
    s.bld1600 += b;
    if (d <= 800) { s.lod += x.cnt[lod] ?? 0; s.edu += (x.cnt[sc] ?? 0) + (x.cnt[un] ?? 0); s.at += x.cnt[at] ?? 0; }
    if (d <= 400) { s.bld400 += b; s.tr += x.cnt[tr] ?? 0; s.wk += x.cnt[wk] ?? 0; for (const o of others) s.oth += x.cnt[o] ?? 0; }
  }
  const ctr = centreOf(fs, g, c.muni);
  const v = (k: string) => num(cellValue(fs, c, k));
  const main = cellValue(fs, c, "main_m");
  return [
    s.bld400, s.bld1600, v("reach800"), v("btw1200"), ctr < 0 ? 0 : dist(g, j, ctr), Number.isFinite(main) && main <= 150 ? 1 : 0,
    s.lod, s.tr, s.wk, s.edu, s.at, s.oth, v("parking"), v("market"), v("slope"),
  ].map((x, i) => (LOGGED.has(PRESENCE_FEATURES[i]) ? Math.log1p(Math.max(0, x)) : x));
}

/** Contribution of each feature (coef x standardised value) and the total (log-odds; only its order inside the opština is used). */
export function presenceParts(fit: PresenceFit, x: number[]): { value: number; parts: number[] } {
  const parts = x.map((v, i) => (fit.sd[i] > 0 ? (fit.coef[i] * (v - fit.mean[i])) / fit.sd[i] : 0));
  return { value: fit.b0 + parts.reduce((a, b) => a + b, 0), parts };
}

/**
 * L2-penalised logistic regression by Newton steps on standardised features (penalty `lambda` on the slopes, not the intercept).
 * shortcut: dense Gauss-Jordan solve, fine for 15 features and some 50 000 cells; use a library if features grow to hundreds.
 */
export function fitLogit(X: number[][], y: number[], lambda = 1, steps = 30): PresenceFit {
  const n = X.length, p = X[0]?.length ?? 0;
  const mean = Array.from({ length: p }, (_, k) => X.reduce((a, r) => a + r[k], 0) / Math.max(1, n));
  const sd = mean.map((m, k) => Math.sqrt(X.reduce((a, r) => a + (r[k] - m) ** 2, 0) / Math.max(1, n)));
  const Z = X.map((r) => [1, ...r.map((v, k) => (sd[k] > 0 ? (v - mean[k]) / sd[k] : 0))]);
  const w = new Array(p + 1).fill(0);
  for (let it = 0; it < steps; it++) {
    const H = Array.from({ length: p + 1 }, (_, a) => Array.from({ length: p + 1 }, (_, b) => (a === b && a > 0 ? lambda : 0)));
    const gr = w.map((wk, k) => (k > 0 ? lambda * wk : 0));
    for (let i = 0; i < n; i++) {
      const z = Z[i];
      let eta = 0;
      for (let k = 0; k <= p; k++) eta += w[k] * z[k];
      const mu = 1 / (1 + Math.exp(-eta));
      const s = mu * (1 - mu);
      for (let a = 0; a <= p; a++) {
        gr[a] += (mu - y[i]) * z[a];
        for (let b = a; b <= p; b++) H[a][b] += s * z[a] * z[b];
      }
    }
    for (let a = 0; a <= p; a++) for (let b = 0; b < a; b++) H[a][b] = H[b][a];
    // solve H d = gr (Gauss-Jordan with partial pivoting)
    const M = H.map((r, a) => [...r, gr[a]]);
    for (let col = 0; col <= p; col++) {
      let piv = col;
      for (let r = col + 1; r <= p; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
      [M[col], M[piv]] = [M[piv], M[col]];
      for (let r = 0; r <= p; r++) {
        if (r === col || M[col][col] === 0) continue;
        const f = M[r][col] / M[col][col];
        for (let k = col; k <= p + 1; k++) M[r][k] -= f * M[col][k];
      }
    }
    let change = 0;
    for (let k = 0; k <= p; k++) {
      const d = M[k][k] === 0 ? 0 : M[k][p + 1] / M[k][k];
      w[k] -= d;
      change = Math.max(change, Math.abs(d));
    }
    if (change < 1e-8) break;
  }
  return { mean, sd, coef: w.slice(1), b0: w[0] };
}

// ------------------------------------------------------------------ stage C and ranking
/** Percentile of each value among all values (mid-rank: ties share the middle), 0..100 whole numbers. */
export function percentiles(values: number[]): number[] {
  const sorted = [...values].sort((a, b) => a - b);
  const lower = (v: number) => {
    let lo = 0, hi = sorted.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (sorted[mid] < v) lo = mid + 1; else hi = mid; }
    return lo;
  };
  const upper = (v: number) => {
    let lo = 0, hi = sorted.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (sorted[mid] <= v) lo = mid + 1; else hi = mid; }
    return lo;
  };
  return values.map((v) => Math.round((100 * (lower(v) + upper(v))) / 2 / sorted.length));
}

export function bandOf(score: number): Band {
  return score >= BAND_EDGES.top ? "top" : score >= BAND_EDGES.mid ? "mid" : "low";
}

/** How far the ranking can be trusted in an opština: from how much of the official list OSM holds there. */
export function confidenceOf(cfg: LocationConfig, typeKey: string, muniName: string): { level: Confidence; share: number | null } {
  const t = typeOf(cfg, typeKey);
  if (!t.official) return { level: "niska", share: null };
  const row = cfg.supply?.completeness[t.official]?.[muniName];
  const share = row?.share ?? null;
  if (share === null) return { level: "niska", share };
  const level = share >= cfg.completeness.medium ? "srednja" : share >= cfg.completeness.min ? "niska" : "iskljuceno";
  return { level, share };
}

/** Rules, measured number and percentile of every cell of one opština (or of all, each ranked in its own opština, when muni is -1). */
export function scoreMunicipality(fs: FeatureSet, cfg: LocationConfig, typeKey: string, muni: number, gate = true): ScoredCell[] {
  if (muni < 0) return fs.municipalities.flatMap((_, m) => scoreMunicipality(fs, cfg, typeKey, m, gate));
  const t = typeOf(cfg, typeKey);
  const p = prep(fs, cfg, typeKey);
  const off = gate && confidenceOf(cfg, typeKey, fs.municipalities[muni]).level === "iskljuceno";
  const out: ScoredCell[] = [];
  const ranked: ScoredCell[] = [];
  fs.cells.forEach((c, j) => {
    if (c.muni !== muni) return;
    const ex = failedRules(fs, c, cfg, typeKey);
    const m = measure(fs, p, j);
    if (!ex.length && m.people < t.min_demand) ex.push(FEW_PEOPLE);
    if (off) ex.push(INCOMPLETE);
    const s: ScoredCell = { id: c.id, muni: c.muni, excluded: ex, value: ex.length ? 0 : m.value, score: 0, perPlace: m.perPlace, people: Math.round(m.people), places: m.places };
    out.push(s);
    if (!ex.length) ranked.push(s);
  });
  percentiles(ranked.map((s) => s.value)).forEach((q, i) => (ranked[i].score = q));
  return out;
}

const median = (a: number[]): number | null => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const h = s.length >> 1;
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
};

/** The best `n` ranked places at least two cells apart, with the typical value of the opština. */
export function topPlaces(scored: ScoredCell[], fs: FeatureSet, cfg: LocationConfig, typeKey: string, n = 3): TopResult {
  const g = geoOf(fs);
  const muni = scored[0]?.muni ?? 0;
  const { level, share } = confidenceOf(cfg, typeKey, fs.municipalities[muni] ?? "");
  const eligible = scored.filter((s) => !s.excluded.length);
  const typical = median(eligible.flatMap((s) => (s.perPlace === null ? [] : [s.perPlace])));
  const picked: Place[] = [];
  const minM = 2 * g.spacing * 0.9;
  for (const s of [...eligible].sort((a, b) => b.value - a.value)) {
    if (picked.length >= n) break;
    const j = g.idx.get(s.id)!;
    if (picked.some((q) => dist(g, g.idx.get(q.id)!, j) < minM)) continue;
    picked.push(describe(s, fs, cfg, typeKey));
  }
  return { places: picked, noGood: picked.length === 0, eligible: eligible.length, typical, confidence: level, share };
}

/** Full explanation of one cell, for the result list and the click card. */
export function describe(s: ScoredCell, fs: FeatureSet, cfg: LocationConfig, typeKey: string): Place {
  const t = typeOf(cfg, typeKey);
  const g = geoOf(fs);
  const j = g.idx.get(s.id)!;
  const c = fs.cells[j];
  const [lat, lon] = cellToLatLng(s.id);
  const v = (k: string) => cellValue(fs, c, k);
  const near = within(fs, g, j, t.reach_m);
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
    let k = 0;
    for (const [i, d] of near) if (d <= 300 + g.spacing / 2 && ci >= 0) k += fs.cells[i].cnt[ci];
    return { category, count: k, withinM: 300 };
  });
  const conf = confidenceOf(cfg, typeKey, fs.municipalities[c.muni] ?? "");
  const fit = t.model === "presence" ? cfg.presence?.types[typeKey] : undefined;
  let drivers: Breakdown["drivers"];
  if (fit) {
    const x = presenceVector(fs, t, j);
    const { parts } = presenceParts(fit, x);
    drivers = parts
      .map((effect, i) => ({ feature: PRESENCE_FEATURES[i] as string, effect, value: LOGGED.has(PRESENCE_FEATURES[i]) ? Math.round(Math.expm1(x[i])) : x[i] }))
      .filter((d) => d.effect > 0)
      .sort((a, b) => b.effect - a.effect)
      .slice(0, 3);
  }
  return {
    ...s,
    lat, lon,
    confidence: conf.level,
    share: conf.share,
    breakdown: {
      model: t.model,
      band: bandOf(s.score),
      reachM: t.reach_m,
      demand: t.demand ?? "pop",
      competitors: { count, nearestM: nearest === null ? null : Math.round(nearest), names, withinM: t.reach_m, official: Object.keys(t.competitors).some((cat) => (cfg.supply?.extra[cat]?.length ?? 0) > 0) },
      facts: { land: v("land"), slope: v("slope"), driveM: v("drive_m"), mainM: v("main_m"), schoolM: v("school_m"), openHa: v("open_ha"), buildings: v("bld") },
      info,
      drivers,
    },
  };
}

// ------------------------------------------------------------------ validation
export interface LooPlace { id: string; value: number; percentile: number; baseline: number; baselinePercentile: number; excluded: boolean }
export interface LooResult { places: LooPlace[]; hitRate: number; baselineHitRate: number; meanPercentile: number; baselineMeanPercentile: number; eligible: number }

/**
 * Leave-one-out check against real places: every existing place of the type in the opština is taken out of the supply, its cell
 * is measured as if the place were new, and we record where that number ranks among all eligible cells of the opština
 * (computed with all places present). Hit = top 20 % (chance = 20 %). A place in an excluded cell counts as a miss.
 * The same places are ranked by the baseline (residents within 1.6 km only, same eligible cells): a model is kept only if
 * its hit rate is higher. The mean percentile equals the AUC against a random eligible cell. The ranking gate is off here.
 */
export function leaveOneOut(fs: FeatureSet, cfg: LocationConfig, typeKey: string, muni: number): LooResult {
  const t = typeOf(cfg, typeKey);
  const p = prep(fs, cfg, typeKey);
  const scored = scoreMunicipality(fs, cfg, typeKey, muni, false);
  const ok = scored.filter((s) => !s.excluded.length);
  const sortedOf = (a: number[]) => a.sort((x, y) => x - y);
  const values = sortedOf(ok.map((s) => s.value));
  const base = sortedOf(ok.map((s) => baselineValue(fs, s.id)));
  // mid-rank: values equal to v count half, so ties favour neither the model nor the baseline
  const rank = (arr: number[], v: number) => {
    const bound = (strict: boolean) => {
      let lo = 0, hi = arr.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (strict ? arr[mid] < v : arr[mid] <= v) lo = mid + 1; else hi = mid; }
      return lo;
    };
    return arr.length ? (bound(true) + bound(false)) / 2 / arr.length : 0;
  };
  const places: LooPlace[] = [];
  for (const s of scored) {
    const j = p.g.idx.get(s.id)!;
    const c = fs.cells[j];
    const n = Object.keys(t.competitors).reduce((a, cat) => a + (c.cnt[fs.categories.indexOf(cat)] ?? 0), 0);
    if (n <= 0) continue;
    const excluded = s.excluded.length > 0;
    const value = measure(fs, p, j, true).value;
    const baseline = baselineValue(fs, s.id);
    for (let k = 0; k < n; k++) {
      places.push({ id: s.id, value, percentile: excluded ? 0 : rank(values, value), baseline, baselinePercentile: excluded ? 0 : rank(base, baseline), excluded });
    }
  }
  const rate = (f: (x: LooPlace) => number) => (places.length ? places.filter((x) => !x.excluded && f(x) >= 0.8).length / places.length : 0);
  const mean = (f: (x: LooPlace) => number) => (places.length ? places.reduce((a, x) => a + f(x), 0) / places.length : 0);
  return {
    places,
    hitRate: rate((x) => x.percentile),
    baselineHitRate: rate((x) => x.baselinePercentile),
    meanPercentile: mean((x) => x.percentile),
    baselineMeanPercentile: mean((x) => x.baselinePercentile),
    eligible: values.length,
  };
}
