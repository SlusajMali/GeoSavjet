import type { Zone } from "../data/suitability";
import { utmToLonLat, type GridInfo, type LonLat } from "./grid";

export interface ZoneStats {
  label: number;
  cells: number;
  area_m2: number;
  meanScore: number;
  centroid: LonLat;
}

/** Size, mean score and centre of every labelled zone (index 0 = label 1). */
export function zoneStats(g: GridInfo, scores: Uint8Array, labels: Int32Array, count: number): ZoneStats[] {
  const cells = new Float64Array(count + 1);
  const sumScore = new Float64Array(count + 1);
  const sumRow = new Float64Array(count + 1);
  const sumCol = new Float64Array(count + 1);
  for (let i = 0; i < labels.length; i++) {
    const l = labels[i];
    if (l === 0) continue;
    const row = (i / g.width) | 0;
    cells[l]++;
    sumScore[l] += scores[i];
    sumRow[l] += row;
    sumCol[l] += i - row * g.width;
  }
  const out: ZoneStats[] = [];
  for (let l = 1; l <= count; l++) {
    const x = g.x0 + (sumCol[l] / cells[l] + 0.5) * g.cell_m;
    const y = g.y1 - (sumRow[l] / cells[l] + 0.5) * g.cell_m;
    out.push({
      label: l,
      cells: cells[l],
      area_m2: cells[l] * g.cell_m * g.cell_m,
      meanScore: Math.round((sumScore[l] / cells[l]) * 10) / 10,
      centroid: utmToLonLat(x, y),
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
