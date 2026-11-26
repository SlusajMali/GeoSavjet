import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseNpy } from "./npy";
import { droughtSign, indices, parcelMedian, pointInPolygon, zoneClasses } from "./cropstatus";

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
