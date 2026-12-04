import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseNpy } from "./npy";
import { droughtSign, indices, parcelMedian, plantingView, pointInPolygon, seasonLayers, zoneClasses } from "./cropstatus";

// bands: B04, B05, B08, B8A, B11, SCL, mask
const scene = (px: number[][]) => {
  const w = px.length;
  const dn = new Uint16Array(7 * w);
  px.forEach((p, i) => p.forEach((v, b) => (dn[b * w + i] = v)));
  return { dn, shape: [7, 1, w] };
};

describe("indices", () => {
  it("removes the 1000 offset and computes NDVI, NDRE, NDMI", () => {
    const { dn, shape } = scene([[1500, 2000, 4500, 3500, 2500, 4, 255]]);
    const r = indices(dn, shape);
    expect(r.ndvi[0]).toBeCloseTo((3500 - 500) / (3500 + 500));
    expect(r.ndre[0]).toBeCloseTo((2500 - 1000) / (2500 + 1000));
    expect(r.ndmi[0]).toBeCloseTo((2500 - 1500) / (2500 + 1500));
    expect(r.clear[0]).toBe(1);
  });
  it("excludes cloud (SCL 8), shadow, nodata and masked pixels", () => {
    const { dn, shape } = scene([
      [1500, 2000, 4500, 3500, 2500, 8, 255],
      [1500, 2000, 4500, 3500, 2500, 3, 255],
      [0, 2000, 0, 3500, 2500, 4, 255],
      [1500, 2000, 4500, 3500, 2500, 4, 0],
      [1500, 2000, 4500, 3500, 2500, 7, 255],
    ]);
    expect([...indices(dn, shape).clear]).toEqual([0, 0, 0, 0, 1]);
  });
  it("treats DN below the 1000 offset as nodata", () => {
    const { dn, shape } = scene([[900, 2000, 4500, 3500, 2500, 4, 255], [1500, 2000, 4500, 3500, 999, 4, 255]]);
    expect([...indices(dn, shape).clear]).toEqual([0, 0]);
  });
  it("reads the recorded fixture without NaN on clear pixels", () => {
    const b = readFileSync(new URL("./__fixtures__/s2-bbox-7x11x17.npy", import.meta.url));
    const { shape, data } = parseNpy(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
    const r = indices(data, shape);
    expect(r.ndvi.length).toBe(11 * 17);
    r.clear.forEach((c, i) => {
      if (c) expect([r.ndvi[i], r.ndre[i], r.ndmi[i]].every(Number.isFinite)).toBe(true);
    });
  });
});

describe("parcelMedian", () => {
  const n = 100;
  const vals = new Float32Array(n).map((_, i) => i / 100);
  const inside = new Uint8Array(n).fill(1);
  const clearN = (k: number) => new Uint8Array(n).map((_, i) => (i < k ? 1 : 0));
  it("is null when under 80 percent of parcel pixels are clear", () => {
    expect(parcelMedian(vals, clearN(79), inside)).toBeNull();
  });
  it("gives the median of clear parcel pixels at exactly 80 percent", () => {
    expect(parcelMedian(vals, clearN(80), inside)).toBeCloseTo(0.395, 3); // median of 0.00..0.79
  });
  it("is null for an empty parcel", () => {
    expect(parcelMedian(vals, clearN(100), new Uint8Array(n))).toBeNull();
  });
});

describe("zoneClasses", () => {
  const inside = (k: number) => new Uint8Array(k).fill(1);
  it("puts exactly +-0.05 into kao prosjek, beyond into slabije and jace", () => {
    const v = Float32Array.from([0.45, 0.55, 0.449, 0.551, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5]);
    const r = zoneClasses(v, inside(12), 0.5);
    expect([...r.cls.slice(0, 4)]).toEqual([2, 2, 1, 3]);
    expect(r.uniform).toBe(false);
    expect(r.tooSmall).toBe(false);
  });
  it("is uniform when every pixel is within +-0.05", () => {
    expect(zoneClasses(new Float32Array(12).fill(0.5), inside(12), 0.5).uniform).toBe(true);
  });
  it("is too small under 12 interior pixels", () => {
    expect(zoneClasses(new Float32Array(11).fill(0.5), inside(11), 0.5).tooSmall).toBe(true);
    expect(zoneClasses(new Float32Array(12).fill(0.5), inside(12), 0.5).tooSmall).toBe(false);
  });
});

describe("droughtSign", () => {
  it("needs both conditions", () => {
    expect(droughtSign(0.1, 0.2, -50, 7)).toBe(true);
    expect(droughtSign(0.15, 0.2, -50, 7)).toBe(false); // NDMI drop only 0.05
    expect(droughtSign(0.1, 0.2, -30, 7)).toBe(false); // balance not low enough
  });
  it("is off outside April to October", () => {
    expect(droughtSign(0.1, 0.2, -50, 11)).toBe(false);
    expect(droughtSign(0.1, 0.2, -50, 3)).toBe(false);
    expect(droughtSign(0.1, 0.2, -50, 4)).toBe(true);
  });
});

describe("pointInPolygon", () => {
  const sq: [number, number][] = [[19, 42], [19.1, 42], [19.1, 42.1], [19, 42.1]];
  it("tells inside from outside", () => {
    expect(pointInPolygon(19.05, 42.05, sq)).toBe(true);
    expect(pointInPolygon(19.2, 42.05, sq)).toBe(false);
    expect(pointInPolygon(19.05, 41.9, sq)).toBe(false);
  });
});

import { fullCells, seriesYears, zoneSides } from "./cropstatus";

describe("zone display helpers", () => {
  // 4 x 4 grid over the unit square, outline is a diamond so corner cells reach outside
  const poly: [number, number][] = [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]];
  it("fullCells drops every cell whose square leaves the outline", () => {
    const out = fullCells(new Uint8Array(16).fill(2), 4, 4, [0, 0, 1, 1], poly);
    expect([out[0], out[3], out[12], out[15]]).toEqual([0, 0, 0, 0]); // corner squares lie outside the diamond
    const sq: [number, number][] = [[0.1, 0.1], [0.9, 0.1], [0.9, 0.9], [0.1, 0.9]];
    const o2 = fullCells(new Uint8Array(16).fill(2), 4, 4, [0, 0, 1, 1], sq);
    expect(Array.from(o2)).toEqual([0, 0, 0, 0, 0, 2, 2, 0, 0, 2, 2, 0, 0, 0, 0, 0]);
  });
  it("zoneSides: weak on the east, strong on the west, none when mixed or tiny", () => {
    const w = 6, h = 4, cls = new Uint8Array(w * h).fill(2);
    for (let r = 0; r < h; r++) { cls[r * w + 5] = 1; cls[r * w + 4] = 1; cls[r * w] = 3; cls[r * w + 1] = 3; }
    expect(zoneSides(cls, w, h)).toMatchObject({ weak: "e", strong: "w", nWeak: 8, nStrong: 8 });
    const scattered = new Uint8Array(w * h).fill(2); for (const i of [0, 5, 18, 23]) scattered[i] = 1; // four corners: centroid is the centre
    expect(zoneSides(scattered, w, h).weak).toBeNull();
  });
  it("zoneSides counts a side only with 5 % of the cells and at least 6", () => {
    const w = 10, h = 10, cls = new Uint8Array(w * h).fill(2);
    for (let r = 0; r < 5; r++) cls[r * w + 9] = 1; // 5 cells: under 6
    expect(zoneSides(cls, w, h)).toMatchObject({ weakReal: false, weak: null });
    cls[5 * w + 9] = 1; // 6 cells: 6 % of 100
    expect(zoneSides(cls, w, h)).toMatchObject({ weakReal: true });
    const big = new Uint8Array(400).fill(2); for (let r = 0; r < 6; r++) big[r * 20 + 19] = 1; // 6 of 400 is 1.5 %
    expect(zoneSides(big, 20, 20).weakReal).toBe(false);
  });
  it("seriesYears splits the last 12 months and the year before", () => {
    const today = new Date("2026-11-26T00:00:00Z");
    const r = seriesYears([{ date: "2026-11-16", ndvi: 0.5 }, { date: "2025-11-16", ndvi: 0.4 }, { date: "2024-01-01", ndvi: 0.3 }, { date: "2026-10-01", ndvi: null }], today);
    expect(r.now).toEqual([{ x: 10, v: 0.5 }]);
    expect(r.before).toEqual([{ x: 10, v: 0.4 }]);
  });
});

describe("Gdje saditi: season layers and planting view", () => {
  it("takes the per-cell median of a season and keeps only growing-season months", () => {
    const sc = (date: string, vals: number[]) => ({ date, ndvi: Float32Array.from(vals) });
    const ys = seasonLayers([sc("2025-05-01", [0.5, NaN]), sc("2025-06-01", [0.7, 0.4]), sc("2025-07-01", [0.6, NaN]), sc("2025-12-01", [0.9, 0.9])], 2);
    expect(ys).toHaveLength(1);
    expect(ys[0]).toMatchObject({ year: "2025", scenes: 3, first: "2025-05-01", last: "2025-07-01" });
    expect(ys[0].ndvi[0]).toBeCloseTo(0.6);
    expect(Number.isNaN(ys[0].ndvi[1])).toBe(true); // one clear read is not enough
  });

  it("marks the top quarter in every season as best and the bottom quarter in every season as weak", () => {
    const n = 64, inside = new Uint8Array(n).fill(1);
    const base = Array.from({ length: n }, (_, i) => 0.4 + i * 0.005);
    const years = ["2024", "2025"].map((year) => ({ year, scenes: 5, first: `${year}-04-10`, last: `${year}-10-10`, ndvi: Float32Array.from(base) }));
    const v = plantingView({ width: 8, height: 8, bbox: [0, 0, 1, 1], inside, years })!;
    expect(v.years).toEqual(["2024", "2025"]);
    expect(v.best).toEqual(Array.from({ length: 17 }, (_, i) => 47 + i));
    expect(v.weak).toEqual(Array.from({ length: 16 }, (_, i) => i));
    expect(v.bestSide).toBe("s"); // row 0 is north, the high cells are the last rows
    expect(v.weakSide).toBe("n");
    expect(v.bestMedian["2025"]).toBeCloseTo(0.4 + 55 * 0.005);
    expect(plantingView({ width: 8, height: 8, bbox: [0, 0, 1, 1], inside, years: years.slice(0, 1) })).toBeNull();
  });
});
