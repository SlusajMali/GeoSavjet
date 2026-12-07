import { describe, expect, it } from "vitest";
import { cellFacts, classShare, isExcluded, labelClassZones, mainLimiting, zoneClass } from "./classes";
import { cellToLonLat, type GridInfo } from "./grid";
import { zoneStats } from "./zones";

const g: GridInfo = { x0: 400000, y1: 4700000, cell_m: 20, width: 5, height: 3 };

describe("labelClassZones", () => {
  it("joins 4-neighbour cells of class S1 or S2, never S3, N, no data or masked", () => {
    // prettier-ignore
    const cls = Uint8Array.from([
      1, 2, 3, 1, 1,
      0, 2, 4, 255, 1,
      2, 0, 1, 1, 0,
    ]);
    const { labels, count } = labelClassZones(g, cls);
    expect(count).toBe(4);
    expect(Array.from(labels)).toEqual([
      1, 1, 0, 2, 2,
      0, 1, 0, 0, 2,
      3, 0, 4, 4, 0,
    ]);
  });

  it("never crosses a block edge (zone_block_cells, as the build)", () => {
    const cls = new Uint8Array(15).fill(1);
    const { count } = labelClassZones(g, cls, 2);
    expect(count).toBe(6); // blocks of 2 x 2 over 5 x 3 cells
  });
});

describe("zoneClass", () => {
  it("is S1 when the mean index is above 75 and at least half the cells are class 1, else S2 (zones.py)", () => {
    const scores = Uint8Array.from([90, 90, 0, 80, 70, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255]);
    const cls = Uint8Array.from([1, 2, 0, 1, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const { labels, count } = labelClassZones(g, cls);
    const stats = zoneStats(g, scores, labels, count, cls);
    expect(stats.map((s) => [s.meanScore, s.cls])).toEqual([[90, "S1"], [75, "S2"]]);
    expect(zoneClass(80, 1, 2)).toBe("S1");
    expect(zoneClass(80, 1, 3)).toBe("S2");
    expect(zoneClass(75, 2, 2)).toBe("S2");
  });
});

describe("isExcluded", () => {
  it("is true when every scored cell is class N with limiting 0 (exclude_municipalities in the build)", () => {
    expect(isExcluded(Uint8Array.from([0, 4, 4, 0]), Uint8Array.from([0, 0, 0, 0]))).toBe(true);
  });
  it("is false with any other class, any limiting code, or no scored cell", () => {
    expect(isExcluded(Uint8Array.from([4, 3]), Uint8Array.from([0, 0]))).toBe(false);
    expect(isExcluded(Uint8Array.from([4, 4]), Uint8Array.from([0, 11]))).toBe(false);
    expect(isExcluded(Uint8Array.from([0, 0]), Uint8Array.from([0, 0]))).toBe(false);
  });
});

describe("classShare", () => {
  it("is the percent of classed cells that are S1 or S2", () => {
    expect(classShare(Uint8Array.from([0, 255, 1, 2, 3, 4]))).toBe(50);
    expect(classShare(Uint8Array.from([0, 0]))).toBeNull();
  });
});

describe("cellFacts", () => {
  const grids = {
    scores: Uint8Array.from([80, 255, 40, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
    classes: Uint8Array.from([2, 0, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
    limiting: Uint8Array.from([11, 0, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
    reason: Uint8Array.from([0, 6, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
    label: Uint8Array.from([3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
  };
  it("reads every grid at the clicked cell", () => {
    const [lon, lat] = cellToLonLat(g, 0, 0);
    expect(cellFacts(g, grids, lon, lat)).toEqual({ score: 80, cls: 2, limiting: 11, reason: 0, label: 3, canyon: false });
    const [lon2, lat2] = cellToLonLat(g, 0, 1);
    expect(cellFacts(g, grids, lon2, lat2)).toEqual({ score: null, cls: 0, limiting: 0, reason: 6, label: 0, canyon: false });
  });
  it("is null outside the grid and treats missing mask grids as 0", () => {
    expect(cellFacts(g, grids, 10, 10)).toBeNull();
    const [lon, lat] = cellToLonLat(g, 0, 2);
    expect(cellFacts(g, { scores: grids.scores }, lon, lat)).toEqual({ score: 40, cls: 0, limiting: 0, reason: 0, label: 0, canyon: false });
  });
});

describe("mainLimiting", () => {
  it("is the limiting code on the most classed cells, ignoring unclassed cells and 'nothing limits'", () => {
    const classes = Uint8Array.from([3, 4, 4, 3, 0, 255, 255, 1]);
    const limiting = Uint8Array.from([2, 2, 11, 0, 11, 11, 11, 0]);
    expect(mainLimiting(classes, limiting)).toBe(2);
    expect(mainLimiting(Uint8Array.from([1, 0]), Uint8Array.from([0, 5]))).toBe(0);
  });
});
