import { cellToLonLat, type GridInfo, type LonLat } from "./grid";
import type { ZoneStats } from "./zones";

/** Provisional rules for the "Najbolja mjesta" list (best-areas mode). Change here, nowhere else. */
export const TOP_RULES = {
  /** how many places the list and the numbered markers show */
  count: 5,
  /** a place must be at least this big to be ranked; smaller zones stay on the map */
  minAreaM2: 50_000, // 5 ha
  /** fallback floor when fewer than `count` zones reach `minAreaM2` (same floor as the headline count) */
  fallbackMinAreaM2: 10_000, // 1 ha
  /** two listed places must lie at least this far apart (between their markers), so the list names different places */
  minSeparationM: 1_500,
  /** rank points added per tenfold area (1 ha = 0, 10 ha = +2, 100 ha = +4): a big area at 89 outranks a 5 ha patch at 90 */
  sizeBonusPerDecade: 2,
};

export interface TopZone {
  rank: number; // 1-based
  stat: ZoneStats;
  /** a cell that lies inside the zone, as close to its centre as possible: where the marker stands */
  anchor: LonLat;
  /** west, south, east, north of the zone's cells, for "fly to" */
  bbox: [number, number, number, number];
}

/** S1 before S2; zones without a class (v1 files) all rank the same. */
const classRank = (s: ZoneStats) => (s.cls === "S2" ? 1 : 0);

/** Rank key: mean score plus a small bonus for size (log scale), so tenths of a point between tiny patches do not bury a large area. */
export function rankKey(s: ZoneStats, rules = TOP_RULES): number {
  return s.meanScore + rules.sizeBonusPerDecade * Math.log10(Math.max(s.area_m2, 10_000) / 10_000);
}

/**
 * The best places of one municipality for the numbered list: zones ranked by mean score plus a small size bonus (`rankKey`),
 * model v2 S1 zones always before S2 zones (zones.py zone_order),
 * with a minimum size and a minimum distance between markers. The marker stands on a real zone cell (a curved
 * zone's centre of mass can lie outside the zone). Pure function, no DOM, so it can move to the backend.
 */
export function pickTopZones(g: GridInfo, labels: Int32Array, stats: ZoneStats[], rules = TOP_RULES): TopZone[] {
  let pool = stats.filter((s) => s.area_m2 >= rules.minAreaM2);
  if (pool.length < rules.count) pool = stats.filter((s) => s.area_m2 >= rules.fallbackMinAreaM2);
  if (!pool.length) return [];
  pool = [...pool].sort((a, b) => classRank(a) - classRank(b) || rankKey(b, rules) - rankKey(a, rules) || b.area_m2 - a.area_m2 || a.label - b.label);

  // one pass over the grid: centre of mass (in cells), nearest member cell to it, and the bounding box, for pooled zones only
  const wanted = new Map<number, number>(); // label -> slot
  pool.forEach((s, slot) => wanted.set(s.label, slot));
  const n = pool.length;
  const sumR = new Float64Array(n), sumC = new Float64Array(n), cells = new Float64Array(n);
  const minR = new Int32Array(n).fill(2 ** 30), maxR = new Int32Array(n).fill(-1);
  const minC = new Int32Array(n).fill(2 ** 30), maxC = new Int32Array(n).fill(-1);
  for (let i = 0; i < labels.length; i++) {
    const l = labels[i];
    if (l === 0) continue;
    const slot = wanted.get(l);
    if (slot === undefined) continue;
    const r = (i / g.width) | 0;
    const c = i - r * g.width;
    sumR[slot] += r; sumC[slot] += c; cells[slot]++;
    if (r < minR[slot]) minR[slot] = r;
    if (r > maxR[slot]) maxR[slot] = r;
    if (c < minC[slot]) minC[slot] = c;
    if (c > maxC[slot]) maxC[slot] = c;
  }
  const centreR = Array.from(sumR, (v, k) => v / cells[k]);
  const centreC = Array.from(sumC, (v, k) => v / cells[k]);
  const bestD = new Float64Array(n).fill(Infinity);
  const anchorR = new Int32Array(n), anchorC = new Int32Array(n);
  for (let i = 0; i < labels.length; i++) {
    const l = labels[i];
    if (l === 0) continue;
    const slot = wanted.get(l);
    if (slot === undefined) continue;
    const r = (i / g.width) | 0;
    const c = i - r * g.width;
    const d = (r - centreR[slot]) ** 2 + (c - centreC[slot]) ** 2;
    if (d < bestD[slot]) { bestD[slot] = d; anchorR[slot] = r; anchorC[slot] = c; }
  }

  // greedy pick in rank order, skipping places too close to one already listed
  const minCells = rules.minSeparationM / g.cell_m;
  const picked: number[] = [];
  for (let slot = 0; slot < n && picked.length < rules.count; slot++) {
    const near = picked.some((p) => Math.hypot(anchorR[p] - anchorR[slot], anchorC[p] - anchorC[slot]) < minCells);
    if (!near) picked.push(slot);
  }

  return picked.map((slot, k) => {
    // bounding box from the outer cell edges (row 0 is north)
    const [w, n0] = cellToLonLat(g, minR[slot] - 0.5, minC[slot] - 0.5);
    const [e, s] = cellToLonLat(g, maxR[slot] + 0.5, maxC[slot] + 0.5);
    return { rank: k + 1, stat: pool[slot], anchor: cellToLonLat(g, anchorR[slot], anchorC[slot]), bbox: [w, s, e, n0] };
  });
}
