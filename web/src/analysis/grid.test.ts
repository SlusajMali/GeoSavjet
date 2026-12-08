import { describe, expect, it } from "vitest";
import {
  NODATA,
  cellToLonLat,
  cornersLonLat,
  labelCells,
  lonLatToCell,
  scoreAt,
  type GridInfo,
} from "./grid";

// Same origin as the real 100 m overview grid (north-west corner of Montenegro's box).
const overview: GridInfo = { x0: 288300, y1: 4824700, cell_m: 100, width: 1601, height: 1911 };

describe("grid <-> lon/lat", () => {
  it("puts the north-west corner of the overview grid inside Montenegro's bounding box", () => {
    const [lon, lat] = cornersLonLat(overview)[0];
    expect(lon).toBeGreaterThan(18.3);
    expect(lon).toBeLessThan(18.6);
    expect(lat).toBeGreaterThan(43.4);
    expect(lat).toBeLessThan(43.7);
  });

  it("returns corners in MapLibre image order: top-left, top-right, bottom-right, bottom-left", () => {
    const [tl, tr, br, bl] = cornersLonLat(overview);
    expect(tr[0]).toBeGreaterThan(tl[0]);
    expect(br[1]).toBeLessThan(tr[1]);
    expect(bl[0]).toBeLessThan(br[0]);
    expect(bl[1]).toBeLessThan(tl[1]);
  });

  it("round-trips a cell centre through lon/lat", () => {
    const [lon, lat] = cellToLonLat(overview, 700, 900);
    expect(lonLatToCell(overview, lon, lat)).toEqual({ row: 700, col: 900 });
  });

  it("returns null for a point outside the grid", () => {
    expect(lonLatToCell(overview, 10, 10)).toBeNull();
  });
});

describe("scoreAt", () => {
  const tiny: GridInfo = { x0: 400000, y1: 4700000, cell_m: 20, width: 3, height: 2 };
  const scores = Uint8Array.from([10, 70, NODATA, 90, 0, 55]);

  it("reads the score of the cell under a point", () => {
    const [lon, lat] = cellToLonLat(tiny, 0, 1);
    expect(scoreAt(tiny, scores, lon, lat)).toBe(70);
  });

  it("returns null where the grid has no data", () => {
    const [lon, lat] = cellToLonLat(tiny, 0, 2);
    expect(scoreAt(tiny, scores, lon, lat)).toBeNull();
  });
});

describe("labelCells", () => {
  const grid: GridInfo = { x0: 0, y1: 0, cell_m: 20, width: 5, height: 4 };
  const byScore = (g: GridInfo, s: Uint8Array, t: number, block = 0) => labelCells(g, (i) => s[i] !== NODATA && s[i] >= t, block);
  // 1 = good (>= 60), 0 = not good. Diagonal neighbours must NOT join (4-connectivity, as in Python).
  const scores = Uint8Array.from([
    80, 80, 0, 0, 70,
    0, 0, 0, 0, 70,
    0, 61, 0, NODATA, 0,
    0, 0, 62, 0, 59,
  ]);

  it("numbers zones in row-major order of their first cell, starting at 1", () => {
    const { labels, count } = byScore(grid, scores, 60);
    expect(count).toBe(4);
    expect(labels[0]).toBe(1);
    expect(labels[1]).toBe(1);
    expect(labels[4]).toBe(2);
    expect(labels[9]).toBe(2);
    expect(labels[11]).toBe(3);
    expect(labels[17]).toBe(4);
  });

  it("does not join diagonal neighbours, nodata or scores below the threshold", () => {
    const { labels } = byScore(grid, scores, 60);
    expect(labels[11]).not.toBe(labels[17]);
    expect(labels[13]).toBe(0);
    expect(labels[19]).toBe(0);
  });

  it("splits a large good area at block edges like the Python build (blocks of 2 cells)", () => {
    const g = { ...grid, width: 5, height: 4 };
    const all = new Uint8Array(20).fill(80);
    const { labels, count } = byScore(g, all, 60, 2);
    // columns 0-1, 2-3, 4 and rows 0-1, 2-3: 3 x 2 = 6 zones
    expect(count).toBe(6);
    expect(labels[0]).toBe(labels[6]); // row 1, col 1: same block
    expect(labels[0]).not.toBe(labels[2]); // col 2: next block
    expect(labels[0]).not.toBe(labels[10]); // row 2: next block
    expect(byScore(g, all, 60).count).toBe(1);
  });
});
