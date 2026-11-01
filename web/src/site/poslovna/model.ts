// Pure helpers for the Poslovna lokacija tool: user weight multipliers, colour classes, feature decoding. No DOM here.
import type { BusinessType, FeatureSet } from "../../analysis/location";

/** User scaling of the provisional weights. 1 means the value from config.json. */
export interface Multipliers {
  pop: number;
  lambda: number;
  attractors: Record<string, number>;
  competitors: Record<string, number>;
}

export function neutral(t: BusinessType): Multipliers {
  return {
    pop: 1,
    lambda: 1,
    attractors: Object.fromEntries(Object.keys(t.attractors).map((k) => [k, 1])),
    competitors: Object.fromEntries(Object.keys(t.competitors).map((k) => [k, 1])),
  };
}

export function isNeutral(m: Multipliers): boolean {
  return m.pop === 1 && m.lambda === 1 && Object.values(m.attractors).every((v) => v === 1) && Object.values(m.competitors).every((v) => v === 1);
}

/** A copy of the business type with the user's multipliers applied. A factor at 0 is dropped, so it no longer counts anywhere. */
export function applyMultipliers(t: BusinessType, m: Multipliers): BusinessType {
  const scale = (src: Record<string, number>, mul: Record<string, number>) => {
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(src)) {
      const f = mul[k] ?? 1;
      if (f > 0) out[k] = v * f;
    }
    return out;
  };
  return { ...t, pop: t.pop * m.pop, lambda: t.lambda * m.lambda, attractors: scale(t.attractors, m.attractors), competitors: scale(t.competitors, m.competitors) };
}

/** Five sequential classes, lightness rises with the value (safe for colour-blind readers). Cantaloupe stays free for selection. */
export const RAMP = ["#17406B", "#0B6AB0", "#1E9CDB", "#72C8EF", "#E3F5FD"] as const;
export const SCORE_EDGES = [20, 40, 60, 80];

export function binOf(v: number, edges: number[]): number {
  let b = 0;
  while (b < edges.length && v >= edges[b]) b++;
  return b;
}

/** Class edges for people per cell: quartile-like cuts of the populated cells, rounded to tidy numbers. */
export function populationEdges(values: number[]): number[] {
  const v = values.filter((x) => x > 0).sort((a, b) => a - b);
  if (v.length < 5) return [10, 50, 200, 800];
  const q = (p: number) => v[Math.min(v.length - 1, Math.floor(p * v.length))];
  const tidy = (x: number) => {
    if (x < 10) return Math.max(1, Math.round(x));
    const mag = 10 ** Math.floor(Math.log10(x));
    return Math.round(x / mag) * mag;
  };
  const edges = [q(0.25), q(0.5), q(0.75), q(0.93)].map(tidy);
  for (let i = 1; i < edges.length; i++) if (edges[i] <= edges[i - 1]) edges[i] = edges[i - 1] + 1;
  return edges;
}

export type FeatureRow = [string, number, number, number[], number];
export interface RawFeatures {
  categories: string[];
  municipalities: string[];
  res: 8 | 9;
  cells: FeatureRow[];
  names: FeatureSet["names"];
}

export function decodeFeatureSet(raw: RawFeatures): FeatureSet {
  return {
    res: raw.res,
    categories: raw.categories,
    municipalities: raw.municipalities,
    names: raw.names,
    cells: raw.cells.map((r) => ({ id: r[0], muni: r[1], pop: r[2], cnt: r[3], roadKm: r[4] })),
  };
}

/** A closed ring of `n` points around a centre, radius in metres (flat-earth approximation, fine for under 5 km). */
export function circleRing(lon: number, lat: number, radius_m: number, n = 64): [number, number][] {
  const dLat = radius_m / 111320;
  const dLon = radius_m / (111320 * Math.cos((lat * Math.PI) / 180));
  const ring: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * 2 * Math.PI;
    ring.push([lon + dLon * Math.cos(a), lat + dLat * Math.sin(a)]);
  }
  return ring;
}
