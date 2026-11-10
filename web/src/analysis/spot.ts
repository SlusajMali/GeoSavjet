import { UNITS, cellToLatLng, getHexagonAreaAvg, gridDisk, latLngToCell } from "h3-js";
import { cellSpacingM, type BusinessType, type FeatureCell, type FeatureSet, type ScoredCell } from "./location";

/**
 * Poslovna lokacija: analysis of ONE spot the visitor clicks on the map.
 * Counts real mapped places inside a circle (300, 500 or 800 m, straight line) and reports the result of the H3 cell under the
 * click (hard rules, measured number, score against the Montenegrin median). No DOM, no fetch.
 */

export type LonLat = [number, number];
export type PointRow = [number, number, string | null];
export interface PointsData { categories: string[]; points: Record<string, PointRow[]> }
export interface RoadsData { classes: string[]; lines: Record<string, Array<Array<[number, number]>>> }

export const SPOT_RADII = [300, 500, 800] as const;
export type SpotRadius = (typeof SPOT_RADII)[number];

export interface CountResult { count: number; nearestM: number | null; names: string[] }

export interface SpotResult {
  lon: number;
  lat: number;
  radius: number;
  cellId: string;
  /** municipality index in the feature set, null when the cell is not in the loaded data */
  muni: number | null;
  /** residents inside the circle (estimate: WorldPop spread over hexagons, shared out by overlap area), null outside the loaded data */
  people: number | null;
  competitors: CountResult & { byCategory: Array<{ category: string; count: number }> };
  schools: CountResult;
  transit: CountResult;
  roads: { km: number; nearestM: number | null };
  /** 0..100 on the same scale as the hex grid (50 = Montenegrin median), null when the cell was not scored */
  score: number | null;
  /** the measured number of the cell (customers, resident-equivalents or children), null when not scored */
  value: number | null;
  ratio: number | null;
  /** ids of the hard rules the cell fails */
  excluded: string[];
  /** share of the eligible cells of the opština that this cell beats, 0..1 */
  beats: number | null;
}

export function haversineM(a: LonLat, b: LonLat): number {
  const p = Math.PI / 180;
  const h = Math.sin(((b[1] - a[1]) * p) / 2) ** 2 + Math.cos(a[1] * p) * Math.cos(b[1] * p) * Math.sin(((b[0] - a[0]) * p) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(h));
}

/** Area of the overlap of two circles (radii r1, r2, centres d apart). */
export function circleOverlap(r1: number, r2: number, d: number): number {
  if (d >= r1 + r2) return 0;
  if (d <= Math.abs(r1 - r2)) return Math.PI * Math.min(r1, r2) ** 2;
  const a = r1 * r1 * Math.acos((d * d + r1 * r1 - r2 * r2) / (2 * d * r1));
  const b = r2 * r2 * Math.acos((d * d + r2 * r2 - r1 * r1) / (2 * d * r2));
  const c = 0.5 * Math.sqrt((-d + r1 + r2) * (d + r1 - r2) * (d - r1 + r2) * (d + r1 + r2));
  return a + b - c;
}

/**
 * Residents inside a circle. Each hexagon is treated as a circle of the same area, so the share of its people that falls in the circle is the
 * share of areas that overlap. This is an estimate, and a rough one at the coarse grid (cells of 0,7 km2).
 */
export function peopleWithin(fs: FeatureSet, byId: Map<string, FeatureCell>, lon: number, lat: number, radius: number): number | null {
  const centre = latLngToCell(lat, lon, fs.res);
  if (!byId.has(centre)) return null;
  const area = getHexagonAreaAvg(fs.res, UNITS.m2);
  const re = Math.sqrt(area / Math.PI);
  const k = Math.ceil((radius + re) / cellSpacingM(fs.res)) + 1;
  let people = 0;
  for (const id of gridDisk(centre, k)) {
    const c = byId.get(id);
    if (!c || c.pop <= 0) continue;
    const [la, lo] = cellToLatLng(id);
    const d = haversineM([lon, lat], [lo, la]);
    people += (c.pop * circleOverlap(radius, re, d)) / (Math.PI * re * re);
  }
  return people;
}

export function countWithin(data: PointsData, categories: string[], lon: number, lat: number, radius: number, maxNames = 3): CountResult {
  let count = 0;
  let nearest: number | null = null;
  const hits: Array<{ d: number; name: string | null }> = [];
  for (const cat of categories) {
    for (const [lo, la, name] of data.points[cat] ?? []) {
      // a cheap box test first, the exact distance only for the few that pass
      if (Math.abs(la - lat) > radius / 111000 || Math.abs(lo - lon) > radius / (111000 * Math.cos((lat * Math.PI) / 180))) continue;
      const d = haversineM([lon, lat], [lo, la]);
      if (d > radius) continue;
      count++;
      if (nearest === null || d < nearest) nearest = d;
      if (name) hits.push({ d, name });
    }
  }
  hits.sort((a, b) => a.d - b.d);
  const names: string[] = [];
  for (const h of hits) if (names.length < maxNames && !names.includes(h.name!)) names.push(h.name!);
  return { count, nearestM: nearest === null ? null : Math.round(nearest), names };
}

/** Ray casting: is the point inside the ring (lon, lat pairs)? */
export function pointInRing(lon: number, lat: number, ring: Array<[number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Places of the given categories inside a ring, for example a walking isochrone: "po putu" instead of straight line. */
export function countInRing(data: PointsData, categories: string[], ring: Array<[number, number]>): number {
  if (ring.length < 3) return 0;
  let n = 0;
  for (const cat of categories) for (const [lo, la] of data.points[cat] ?? []) if (pointInRing(lo, la, ring)) n++;
  return n;
}

/** Nearest place of the given categories by straight line, for routing to it. */
export function nearestOf(data: PointsData, categories: string[], lon: number, lat: number): { lon: number; lat: number; name: string | null; distM: number } | null {
  let best: { lon: number; lat: number; name: string | null; distM: number } | null = null;
  for (const cat of categories) for (const [lo, la, name] of data.points[cat] ?? []) {
    const d = haversineM([lon, lat], [lo, la]);
    if (!best || d < best.distM) best = { lon: lo, lat: la, name, distM: d };
  }
  return best;
}

/** Length of main road inside the circle (km) and the distance to the nearest main road. Flat-earth maths, fine at this scale. */
export function roadAccess(roads: RoadsData, lon: number, lat: number, radius: number): { km: number; nearestM: number | null } {
  const kx = 111320 * Math.cos((lat * Math.PI) / 180), ky = 110574;
  const reach = radius * 6;
  let inside = 0;
  let nearest = Infinity;
  for (const cls of roads.classes) {
    for (const line of roads.lines[cls] ?? []) {
      for (let i = 0; i + 1 < line.length; i++) {
        const ax = (line[i][0] - lon) * kx, ay = (line[i][1] - lat) * ky;
        const bx = (line[i + 1][0] - lon) * kx, by = (line[i + 1][1] - lat) * ky;
        if ((ax > reach && bx > reach) || (ax < -reach && bx < -reach) || (ay > reach && by > reach) || (ay < -reach && by < -reach)) continue;
        const dx = bx - ax, dy = by - ay;
        const len2 = dx * dx + dy * dy;
        const t = len2 > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
        const d = Math.hypot(ax + t * dx, ay + t * dy);
        if (d < nearest) nearest = d;
        // part of the segment inside the circle: solve |a + t d| <= radius for t in 0..1
        if (len2 > 0) {
          const bq = ax * dx + ay * dy, cq = ax * ax + ay * ay - radius * radius;
          const disc = bq * bq - len2 * cq;
          if (disc > 0) {
            const r = Math.sqrt(disc);
            const t0 = Math.max(0, (-bq - r) / len2), t1 = Math.min(1, (-bq + r) / len2);
            if (t1 > t0) inside += (t1 - t0) * Math.sqrt(len2);
          }
        }
      }
    }
  }
  return { km: inside / 1000, nearestM: Number.isFinite(nearest) && nearest < reach ? Math.round(nearest) : null };
}

export interface SpotArgs {
  fs: FeatureSet;
  byId: Map<string, FeatureCell>;
  type: BusinessType;
  points: PointsData | null;
  roads: RoadsData | null;
  lon: number;
  lat: number;
  radius: number;
  /** the scored cells of the current result, by H3 id */
  scored: Map<string, ScoredCell>;
}

const EMPTY: CountResult = { count: 0, nearestM: null, names: [] };

export function analyseSpot(a: SpotArgs): SpotResult {
  const { fs, byId, type, lon, lat, radius } = a;
  const cellId = latLngToCell(lat, lon, fs.res);
  const cell = byId.get(cellId);
  const muni = cell ? cell.muni : null;
  const compCats = Object.keys(type.competitors);
  const pts = a.points;
  const competitors = pts ? countWithin(pts, compCats, lon, lat, radius) : EMPTY;
  const byCategory = pts ? compCats.map((category) => ({ category, count: countWithin(pts, [category], lon, lat, radius, 0).count })) : [];
  const sc = a.scored.get(cellId);
  let beats: number | null = null;
  if (sc && !sc.excluded.length) {
    let n = 0, below = 0;
    for (const o of a.scored.values()) {
      if (o.muni !== sc.muni || o.excluded.length) continue;
      n++;
      if (o.value < sc.value) below++;
    }
    beats = n ? below / n : null;
  }
  return {
    lon, lat, radius, cellId, muni,
    people: peopleWithin(fs, byId, lon, lat, radius),
    competitors: { ...competitors, byCategory },
    schools: pts ? countWithin(pts, ["school"], lon, lat, radius) : EMPTY,
    transit: pts ? countWithin(pts, ["transit"], lon, lat, radius) : EMPTY,
    roads: a.roads ? roadAccess(a.roads, lon, lat, radius) : { km: 0, nearestM: null },
    score: sc ? sc.score : null,
    value: sc && !sc.excluded.length ? sc.value : null,
    ratio: sc && !sc.excluded.length ? sc.ratio : null,
    excluded: sc ? sc.excluded : [],
    beats,
  };
}
