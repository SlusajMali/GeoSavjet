// Model v2 grids in the browser: FAO class zones, the facts of one clicked cell, and the exclusion test. Maths only, no text
// (texts: explain/classes.ts). Codes follow data-prep/geosavjet/scoring.py fao_class and outputs.py.
import type { ZoneClass } from "../data/suitability";
import { labelCells, lonLatToCell, NODATA, type GridInfo } from "./grid";

/** Class codes of <crop>/<slug>.class.bin.gz. 0 = no data; 255 = masked (not written by the current build, read the same). */
export const CLASS_S1 = 1;
export const CLASS_S2 = 2;
export const CLASS_N = 4;
const S1_INDEX = 75; // zones.py S1_THRESHOLD: an S1 zone's mean index is above this

const isZoneCell = (c: number) => c === CLASS_S1 || c === CLASS_S2;
const isClassed = (c: number) => c >= 1 && c <= 4;

/** Zones as the build finds them: 4-neighbour cells of class S1 or S2, never across a block edge (zone_block_cells). */
export function labelClassZones(g: GridInfo, classes: Uint8Array, blockCells = 0): { labels: Int32Array; count: number } {
  return labelCells(g, (i) => isZoneCell(classes[i]), blockCells);
}

/** Class of a zone (zones.py): S1 when the mean index is above 75 and at least half its cells are class 1, else S2. */
export function zoneClass(meanIndex: number, s1Cells: number, cells: number): ZoneClass {
  return meanIndex > S1_INDEX && s1Cells * 2 >= cells ? "S1" : "S2";
}

/**
 * True when the build excluded the crop in this municipality (crops.json exclude_municipalities): every classed cell is
 * N with limiting code 0. Cells of class N for a real reason always carry a limiting code, so this needs no config.
 */
export function isExcluded(classes: Uint8Array, limiting: Uint8Array): boolean {
  let any = false;
  for (let i = 0; i < classes.length; i++) {
    const c = classes[i];
    if (!isClassed(c)) continue;
    if (c !== CLASS_N || limiting[i] !== 0) return false;
    any = true;
  }
  return any;
}

/** The limiting code (limiting.bin.gz) on the most classed cells of a municipality, 0 when nothing limits (no-zone window). */
export function mainLimiting(classes: Uint8Array, limiting: Uint8Array): number {
  const n = new Map<number, number>();
  for (let i = 0; i < classes.length; i++) if (isClassed(classes[i]) && limiting[i]) n.set(limiting[i], (n.get(limiting[i]) ?? 0) + 1);
  let best = 0;
  for (const [k, c] of n) if (c > (n.get(best) ?? 0)) best = k;
  return best;
}

/** Percent (whole number) of the classed cells that are S1 or S2; null when nothing is classed. */
export function classShare(classes: Uint8Array): number | null {
  let classed = 0;
  let good = 0;
  for (const c of classes) {
    if (!isClassed(c)) continue;
    classed++;
    if (isZoneCell(c)) good++;
  }
  return classed ? Math.round((good / classed) * 100) : null;
}

export interface CellGrids {
  scores: Uint8Array;
  classes?: Uint8Array;
  limiting?: Uint8Array;
  /** <slug>/mask_reason.bin.gz */
  reason?: Uint8Array;
  /** <slug>/mask_label.bin.gz */
  label?: Uint8Array;
  /** <slug>/canyon.bin.gz, 1 = canyon */
  canyon?: Uint8Array;
}

export interface CellFacts {
  /** 0..100, null where the cell has no score */
  score: number | null;
  /** class code (0 = none) */
  cls: number;
  /** limiting code (0 = none) */
  limiting: number;
  /** mask reason code 1-8 (0 = not masked) */
  reason: number;
  /** mask label code 1-6 (0 = none) */
  label: number;
  /** an inaccessible canyon (no score) */
  canyon: boolean;
}

/** Everything the grids say about the clicked cell; null outside the grid. A grid that is not loaded reads as 0. */
export function cellFacts(g: GridInfo, grids: CellGrids, lon: number, lat: number): CellFacts | null {
  const cell = lonLatToCell(g, lon, lat);
  if (!cell) return null;
  const i = cell.row * g.width + cell.col;
  const v = grids.scores[i];
  return {
    score: v === NODATA ? null : v,
    cls: grids.classes?.[i] ?? 0,
    limiting: grids.limiting?.[i] ?? 0,
    reason: grids.reason?.[i] ?? 0,
    label: grids.label?.[i] ?? 0,
    canyon: grids.canyon?.[i] === 1,
  };
}
