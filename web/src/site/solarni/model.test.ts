import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseFeatures, type RawSolarFeatures, type SolarConfig } from "../../analysis/solar";
import {
  aspectSector,
  defaultConstraints,
  COUNTRY_MIN_GAP_M,
  evaluateAll,
  failReasons,
  haversineM,
  pickTop,
  pointInPolys,
  polysFromGeoJSON,
  protectedCellIds,
  restrictCell,
} from "./model";

const dir = fileURLToPath(new URL("../../../public/data/solar/", import.meta.url));
const read = <T>(f: string): T => JSON.parse(readFileSync(dir + f, "utf8")) as T;
const cfg = read<SolarConfig>("config.json");
const fs = parseFeatures(read<RawSolarFeatures>("features_r8.json"));
const prot = polysFromGeoJSON(read("protected.json"));
const protIds = protectedCellIds(fs, prot);

describe("aspectSector", () => {
  it("maps degrees to eight sectors", () => {
    expect(aspectSector(0)).toBe(0);
    expect(aspectSector(359)).toBe(0);
    expect(aspectSector(180)).toBe(4);
    expect(aspectSector(100)).toBe(2);
  });
});

describe("evaluateAll", () => {
  it("passes some cells with the defaults and fails the rest with a reason", () => {
    const ev = evaluateAll(fs, cfg, defaultConstraints(), protIds);
    expect(ev.matching.length).toBeGreaterThan(100);
    expect(ev.failed.size).toBeGreaterThan(100);
    for (const r of ev.failed.values()) expect(r.length).toBeGreaterThan(0);
  });

  it("is sorted best first", () => {
    const ev = evaluateAll(fs, cfg, defaultConstraints(), protIds);
    for (let i = 1; i < ev.matching.length; i++) expect(ev.matching[i - 1].score).toBeGreaterThanOrEqual(ev.matching[i].score);
  });

  it("returns nothing when no aspect and a huge area are demanded", () => {
    const k = { ...defaultConstraints(), minHa: 500 };
    expect(evaluateAll(fs, cfg, k, protIds).matching).toHaveLength(0);
  });

  it("more constraints never add cells", () => {
    const loose = { ...defaultConstraints(), minYield: 1000, maxSlopeDeg: 15, maxRoadM: null, maxGridM: null, maxElevM: 1800 };
    const tight = { ...loose, minYield: 1300, maxSlopeDeg: 6 };
    expect(evaluateAll(fs, cfg, tight, protIds).matching.length).toBeLessThan(evaluateAll(fs, cfg, loose, protIds).matching.length);
  });

  it("keeps only the chosen municipality", () => {
    const k = { ...defaultConstraints(), muni: 5 };
    const ev = evaluateAll(fs, cfg, k, protIds);
    expect(ev.matching.every((m) => m.cell.muni === 5)).toBe(true);
  });

  it("a tiny municipality (Tivat) may have few or no cells, never crashes", () => {
    const k = { ...defaultConstraints(), muni: 17 };
    const ev = evaluateAll(fs, cfg, k, protIds);
    expect(pickTop(ev, fs, cfg, protIds).length).toBeLessThanOrEqual(3);
  });
});

describe("cover filter", () => {
  it("restricts eligible land to allowed classes and renormalises shares", () => {
    const c = fs.cells.find((x) => x.shares && x.shares.crop > 0.2 && x.shares.crop < 0.8 && x.eligibleHa > 5)!;
    const k = defaultConstraints();
    k.covers.crop = false;
    const r = restrictCell(c, k);
    expect(r.eligibleHa).toBeLessThan(c.eligibleHa);
    expect(r.shares!.crop).toBe(0);
    expect(r.shares!.bare + r.shares!.grass + r.shares!.shrub).toBeCloseTo(1, 5);
    expect(failReasons(c, { ...k, covers: { bare: false, grass: false, shrub: false, crop: false } }, cfg, false)).toContain("cover");
  });
});

describe("protected areas", () => {
  it("point in polygon respects holes and bbox", () => {
    const sq = polysFromGeoJSON({
      features: [{ geometry: { type: "Polygon", coordinates: [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]], [[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]]] } }],
    });
    expect(pointInPolys(2, 2, sq)).toBe(true);
    expect(pointInPolys(5, 5, sq)).toBe(false);
    expect(pointInPolys(20, 20, sq)).toBe(false);
  });

  it("finds hexagons inside real parks and drops them when excluded", () => {
    expect(protIds.size).toBeGreaterThan(20);
    const keep = evaluateAll(fs, cfg, { ...defaultConstraints(), excludeProtected: false }, protIds).matching.length;
    const drop = evaluateAll(fs, cfg, defaultConstraints(), protIds).matching.length;
    expect(drop).toBeLessThanOrEqual(keep);
  });
});

describe("pickTop", () => {
  it("returns at most three sites with kWp from the eligible land", () => {
    const ev = evaluateAll(fs, cfg, defaultConstraints(), protIds);
    const top = pickTop(ev, fs, cfg, protIds);
    expect(top.length).toBe(3);
    for (const s of top) {
      expect(s.kwp).toBe(Math.round(s.eligibleHa * 600));
      expect(s.mwhYear).toBeGreaterThan(0);
    }
  });

  it("keeps the whole-country top three far apart (at least 15 km asked, 25 km used)", () => {
    const ev = evaluateAll(fs, cfg, defaultConstraints(), protIds);
    const top = pickTop(ev, fs, cfg, protIds, 3, true);
    expect(top.length).toBe(3);
    for (let i = 0; i < top.length; i++)
      for (let j = i + 1; j < top.length; j++) expect(haversineM([top[i].lat, top[i].lon], [top[j].lat, top[j].lon])).toBeGreaterThanOrEqual(Math.max(15000, COUNTRY_MIN_GAP_M));
  });
});
