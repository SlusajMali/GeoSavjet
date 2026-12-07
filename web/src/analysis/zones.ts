import type { Zone, ZoneClass } from "../data/suitability";
import { zoneClass } from "./classes";
import type { MultiPolygon } from "geojson";
import { utmToLonLat, type GridInfo, type LonLat } from "./grid";

export interface ZoneStats {
  label: number;
  cells: number;
  area_m2: number;
  meanScore: number;
  centroid: LonLat;
  /** model v2 (zoneStats with the class grid): S1 or S2 by the rule of the build */
  cls?: ZoneClass;
}

/** Size, mean score and centre of every labelled zone (index 0 = label 1); with the class grid (model v2) also its class. */
export function zoneStats(g: GridInfo, scores: Uint8Array, labels: Int32Array, count: number, classes?: Uint8Array): ZoneStats[] {
  const cells = new Float64Array(count + 1);
  const s1Cells = new Float64Array(count + 1);
  const sumScore = new Float64Array(count + 1);
  const sumRow = new Float64Array(count + 1);
  const sumCol = new Float64Array(count + 1);
  for (let i = 0; i < labels.length; i++) {
    const l = labels[i];
    if (l === 0) continue;
    const row = (i / g.width) | 0;
    cells[l]++;
    sumScore[l] += scores[i];
    if (classes && classes[i] === 1) s1Cells[l]++;
    sumRow[l] += row;
    sumCol[l] += i - row * g.width;
  }
  const out: ZoneStats[] = [];
  for (let l = 1; l <= count; l++) {
    const x = g.x0 + (sumCol[l] / cells[l] + 0.5) * g.cell_m;
    const y = g.y1 - (sumRow[l] / cells[l] + 0.5) * g.cell_m;
    const cls = classes ? { cls: zoneClass(sumScore[l] / cells[l], s1Cells[l], cells[l]) } : {};
    out.push({
      label: l,
      cells: cells[l],
      area_m2: cells[l] * g.cell_m * g.cell_m,
      meanScore: Math.round((sumScore[l] / cells[l]) * 10) / 10,
      centroid: utmToLonLat(x, y),
      ...cls,
    });
  }
  return out;
}

const MAX_CENTROID_SHIFT_DEG = 0.003; // about 250 m
const MAX_SIZE_DIFFERENCE = 0.1;

/**
 * The browser re-finds zones from rounded scores, so a zone can be a few rim cells bigger than the
 * one the Python build listed. Link them by place and size instead of by exact cell count.
 */
export function matchListedZone(stat: ZoneStats, zones: Zone[]): Zone | null {
  let best: Zone | null = null;
  let bestShift = Infinity;
  for (const z of zones) {
    const dLon = Math.abs(z.centroid_lonlat[0] - stat.centroid[0]);
    const dLat = Math.abs(z.centroid_lonlat[1] - stat.centroid[1]);
    if (dLon > MAX_CENTROID_SHIFT_DEG || dLat > MAX_CENTROID_SHIFT_DEG) continue;
    if (Math.abs(stat.cells - z.cells) / z.cells > MAX_SIZE_DIFFERENCE) continue;
    const shift = dLon + dLat;
    if (shift < bestShift) {
      best = z;
      bestShift = shift;
    }
  }
  return best;
}

/** Model v2: the build decides a zone's class on the unrounded index, the browser on rounded scores, so near the 75 edge they
 * can differ. Where a listed zone matches, its class wins (zone card verdict, top list words and the S1-first order agree). */
export function preferListedClass(stats: ZoneStats[], zones: Zone[]): void {
  // most labelled zones are far smaller than the smallest listed one and can never match it (review r1-web: 274 ms on Nikšić)
  const floor = Math.min(...zones.map((z) => z.cells)) * (1 - MAX_SIZE_DIFFERENCE);
  for (const s of stats) if (s.cells >= floor) s.cls = matchListedZone(s, zones)?.class ?? s.cls;
}

/** The real outline of one zone: its cells as row-run rectangles kept as separate small polygons on purpose (topParcels clips each parcel against only the ones beside it). Not the bounding box, which a zone fills only about two thirds. */
export function zonePolygon(g: GridInfo, labels: Int32Array, label: number): MultiPolygon {
  const coordinates: MultiPolygon["coordinates"] = [];
  const edge = (c: number, r: number) => utmToLonLat(g.x0 + c * g.cell_m, g.y1 - r * g.cell_m);
  for (let r = 0; r < g.height; r++) {
    for (let c = 0; c < g.width; c++) {
      if (labels[r * g.width + c] !== label) continue;
      let c1 = c + 1;
      while (c1 < g.width && labels[r * g.width + c1] === label) c1++;
      const nw = edge(c, r), ne = edge(c1, r), se = edge(c1, r + 1), sw = edge(c, r + 1);
      coordinates.push([[nw, ne, se, sw, nw]]);
      c = c1;
    }
  }
  return { type: "MultiPolygon", coordinates };
}
