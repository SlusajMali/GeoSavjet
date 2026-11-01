import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { scoreMunicipality, topPlaces, type BusinessType, type LocationConfig } from "../../analysis/location";
import { applyMultipliers, binOf, circleRing, decodeFeatureSet, isNeutral, neutral, populationEdges, type RawFeatures } from "./model";

const t: BusinessType = { label: "Kafić", radius_m: 500, lambda: 0.6, pop: 1, attractors: { university: 300, transit: 20 }, competitors: { cafe: 1, restaurant: 0.3 } };
const dir = new URL("../../../public/data/location/", import.meta.url);

describe("multipliers", () => {
  it("neutral changes nothing", () => {
    expect(applyMultipliers(t, neutral(t))).toEqual(t);
    expect(isNeutral(neutral(t))).toBe(true);
  });
  it("scales weights and drops a factor set to zero", () => {
    const m = neutral(t);
    m.pop = 0.5; m.lambda = 2; m.attractors.university = 0; m.competitors.cafe = 1.5;
    const a = applyMultipliers(t, m);
    expect(a.pop).toBe(0.5);
    expect(a.lambda).toBeCloseTo(1.2);
    expect(a.attractors).toEqual({ transit: 20 });
    expect(a.competitors.cafe).toBe(1.5);
    expect(isNeutral(m)).toBe(false);
  });
});

describe("classes", () => {
  it("puts values into five bins", () => {
    const e = [20, 40, 60, 80];
    expect([0, 19, 20, 59, 80, 100].map((v) => binOf(v, e))).toEqual([0, 0, 1, 2, 4, 4]);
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
  const cfg = JSON.parse(readFileSync(new URL("config.json", dir), "utf-8")) as LocationConfig;
  const raw = JSON.parse(readFileSync(new URL("features_r9/savnik.json", dir), "utf-8")) as RawFeatures;
  const fs = decodeFeatureSet(raw);
  const muni = fs.municipalities.indexOf("Šavnik");
  it("scores a tiny opština, and switching competition off lets the best cell reach 100", () => {
    const base = scoreMunicipality(fs, cfg, "kafic", muni);
    expect(base.length).toBeGreaterThan(0);
    const m = neutral(cfg.business_types.kafic);
    m.lambda = 0;
    const cfg2: LocationConfig = { ...cfg, business_types: { ...cfg.business_types, kafic: applyMultipliers(cfg.business_types.kafic, m) } };
    const free = scoreMunicipality(fs, cfg2, "kafic", muni);
    expect(Math.max(...free.map((s) => s.score))).toBe(100);
    expect(topPlaces(free, fs, cfg2, "kafic", 3).length).toBeGreaterThan(0);
  });
  it("describes one chosen cell by passing only that cell to topPlaces", () => {
    const scored = scoreMunicipality(fs, cfg, "kafic", muni);
    const pick = scored[Math.floor(scored.length / 2)];
    const p = topPlaces([pick], fs, cfg, "kafic", 1);
    expect(p).toHaveLength(1);
    expect(p[0].id).toBe(pick.id);
  });
});
