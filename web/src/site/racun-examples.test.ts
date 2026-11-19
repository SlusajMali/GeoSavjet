import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { agriNumbers, agriSteps, exampleZone, solarNumbers, solarSteps } from "./racun-examples";
import { parseFeatures, siteScore } from "../analysis/solar";

const zoneFile = (crop: string, slug: string) =>
  JSON.parse(readFileSync(fileURLToPath(new URL(`../../public/data/suitability/${crop}/${slug}.json`, import.meta.url)), "utf8"));

describe("racun live example, agriculture", () => {
  it("recomputes the published zone score from its factor means", () => {
    for (const [crop, slug] of [["vinova_loza", "podgorica"], ["jabuka", "bijelo_polje"], ["maslina", "bar"]]) {
      const res = zoneFile(crop, slug);
      const z = exampleZone(res.zones);
      expect(Math.abs(z.mean_score - 75)).toBeLessThan(5);
      const k = agriNumbers(crop, z.factor_means);
      expect(k.P).toBeCloseTo(k.sumWF / k.sumW, 10);
      // the map averages cell scores, the page scores the averaged factors: the two agree within a point or two
      expect(Math.abs(k.O - z.mean_score)).toBeLessThan(3);
      expect(agriSteps(crop, crop, slug, res)).toHaveLength(6);
    }
  });

  it("follows the formula on a hand-checked case", () => {
    const k = agriNumbers("jabuka", { elevation: 1, slope: 0.5, cold: 1, warmth: 0.8, precip: 1, ndvi: 0.5, aspect: 0.2, humidity: null, frost: null, chill: null, gdd: null, soil: null });
    // jabuka has no aspect factor; weights elevation .21, slope .21, precip .13, ndvi .09
    expect(k.sumW).toBeCloseTo(0.64, 10);
    expect(k.sumWF).toBeCloseTo(0.21 + 0.105 + 0.13 + 0.045, 10);
    expect(k.M).toBe(0.5);
    expect(k.minKey).toBe("slope");
    expect(k.O).toBeCloseTo((100 * 0.49) / 0.64 * 0.5, 8);
    expect(k.gain.elevation).toBe(0);
    expect(k.gain.slope).toBeCloseTo((100 * 0.5 * 0.21 * 0.5) / 0.64, 8);
  });
});

describe("racun live example, solar", () => {
  const read = (f: string) => JSON.parse(readFileSync(fileURLToPath(new URL(`../../public/data/solar/${f}`, import.meta.url)), "utf8"));
  const fs = parseFeatures(read("features_r8.json"));
  const cfg = read("config.json");

  it("rebuilds the score of the best site from its seven factors", () => {
    for (const name of ["Podgorica", "Ulcinj"]) {
      const muni = fs.municipalities.indexOf(name);
      const k = solarNumbers(fs, cfg, muni);
      const cell = fs.cells.find((c) => c.id === k.site.id)!;
      expect(siteScore(cell, cfg).score).toBe(k.site.score);
      expect(Math.round(100 * k.sum * (1 - k.snow))).toBe(k.site.score);
      // a factor already at 1 cannot add anything
      for (const key of k.keys) if (k.site.factors[key] === 1) expect(k.gain[key]).toBe(0);
      expect(solarSteps(fs, cfg, muni)).toHaveLength(6);
    }
  });

  it("matches the static Podgorica example on the page (Grbavci, 94)", () => {
    const k = solarNumbers(fs, cfg, fs.municipalities.indexOf("Podgorica"));
    expect(k.site.settlementName).toBe("Grbavci");
    expect(k.site.score).toBe(94);
  });
});

describe("fmt", () => {
  it("writes Bosnian numbers", async () => {
    const { fmt } = await import("./racun-scrolly");
    expect(fmt(1554.4, 0)).toBe("1.554");
    expect(fmt(0.5612, 2)).toBe("0,56");
    expect(fmt(25245.84, 1)).toBe("25.245,8");
    expect(fmt(-0.6, 2)).toBe("−0,60");
  });
});
