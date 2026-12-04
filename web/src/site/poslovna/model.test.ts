import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { addSupply, decodeFeatures, INCOMPLETE, scoreMunicipality, topPlaces, type LocationConfig, type RawFeatures, type Supply } from "../../analysis/location";
import { EXCLUDED_BIN, SCORE_EDGES, binOf, circleRing, hexBin, populationEdges } from "./model";

const dir = new URL("../../../public/data/location/", import.meta.url);

describe("classes", () => {
  it("puts ranks into five bins, the last one is the top 10 % of the opština", () => {
    expect(SCORE_EDGES).toEqual([20, 40, 60, 90]);
    expect([0, 19, 20, 39, 40, 59, 60, 89, 90, 100].map((v) => binOf(v, SCORE_EDGES))).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
  });
  it("an excluded cell gets its own class whatever its value", () => {
    expect(hexBin({ excluded: ["land_half"] }, 90, SCORE_EDGES)).toBe(EXCLUDED_BIN);
    expect(hexBin({ excluded: [] }, 90, SCORE_EDGES)).toBe(4);
  });
  it("gives strictly rising population edges, with a fallback for tiny samples", () => {
    const e = populationEdges(Array.from({ length: 500 }, (_, i) => 1 + i * 3));
    expect(e.every((x, i) => i === 0 || x > e[i - 1])).toBe(true);
    expect(populationEdges([1, 2])).toHaveLength(4);
  });
  it("draws a closed circle of about the requested radius", () => {
    const r = circleRing(19.2, 42.4, 500);
    expect(r[0]).toEqual(r[r.length - 1]);
    expect(Math.abs(r[16][1] - 42.4) * 111320).toBeCloseTo(500, -1);
  });
});

describe("real data", () => {
  const supply = JSON.parse(readFileSync(new URL("supply.json", dir), "utf-8")) as Supply;
  const cfg = { ...(JSON.parse(readFileSync(new URL("config.json", dir), "utf-8")) as LocationConfig), supply };
  const fs = addSupply(decodeFeatures(JSON.parse(readFileSync(new URL("features_r9/savnik.json", dir), "utf-8")) as RawFeatures), supply);
  const muni = fs.municipalities.indexOf("Šavnik");
  it("Šavnik: OSM has none of its 6 school units, so the škola ranking is switched off", () => {
    const s = scoreMunicipality(fs, cfg, "skola", muni);
    expect(s.length).toBeGreaterThan(0);
    expect(s.every((c) => c.excluded.includes(INCOMPLETE))).toBe(true);
    const r = topPlaces(s, fs, cfg, "skola", 3);
    expect(r.noGood).toBe(true);
    expect(r.confidence).toBe("iskljuceno");
  }, 20_000);
  it("Šavnik: the Montefarm pharmacy (not in OSM) is in the supply", () => {
    const pi = fs.categories.indexOf("pharmacy");
    expect(fs.cells.filter((c) => c.muni === muni).reduce((a, c) => a + c.cnt[pi], 0)).toBeGreaterThanOrEqual(1);
  }, 20_000);
  it("every type scores without errors there", () => {
    for (const k of Object.keys(cfg.business_types)) expect(() => scoreMunicipality(fs, cfg, k, muni)).not.toThrow();
  }, 30000);
});
