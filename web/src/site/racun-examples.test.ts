import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { agriNumbersV2, agriSteps, classOfIndex, exampleZone, solarNumbers, solarSteps, sqrtIndex } from "./racun-examples";
import { parseFeatures, siteScore } from "../analysis/solar";
import { e2sfcaNumbers, presenceNumbers, presenceSteps, e2sfcaSteps, waterNumbers, waterSteps } from "./racun-examples";
import { addStreets, addSupply, decodeFeatures, scoreMunicipality } from "../analysis/location";
import { readingAt } from "../analysis/waterstatus";

const v2File = (path: string) =>
  JSON.parse(readFileSync(fileURLToPath(new URL(`../../public/data/suitability-v2/${path}`, import.meta.url)), "utf8"));
const hasV2 = existsSync(fileURLToPath(new URL("../../public/data/suitability-v2/index.json", import.meta.url)));

describe("square-root index (scoring.py sqrt_index)", () => {
  it("is the lowest rating times the root of the other ratings / 100", () => {
    expect(sqrtIndex([100, 100])).toBe(100);
    expect(sqrtIndex([80])).toBe(80);
    expect(sqrtIndex([80, 90, 50])).toBeCloseTo(50 * Math.sqrt(0.8 * 0.9), 10);
    // a tied minimum leaves the product once
    expect(sqrtIndex([60, 60])).toBeCloseTo(60 * Math.sqrt(0.6), 10);
    expect(sqrtIndex([])).toBeNull();
  });
});

describe("FAO class of a place (scoring.py fao_class)", () => {
  it("is the worse of the index class and the lowest-rating class", () => {
    expect(classOfIndex(76)).toBe(1);
    expect(classOfIndex(75)).toBe(2);
    expect(classOfIndex(50)).toBe(2);
    expect(classOfIndex(49)).toBe(3);
    expect(classOfIndex(24)).toBe(4);
    const k = agriNumbersV2("jabuka", { frost: 100, slope: 99.2, elevation: 83.4, rock: 100, leptosol: null, ph: 98.7, chill: 100, warmth: 100 });
    expect(k.climate.index).toBe(100);
    expect(k.index).toBeCloseTo(83.4 * Math.sqrt(0.992 * 0.987), 8);
    expect(k.indexClass).toBe(1);
    expect(k.minKey).toBe("elevation");
    expect(k.ratingClass).toBe(2);
    expect(k.cls).toBe(2);
  });
});

describe("racun example zone guards", () => {
  const zone = (id: number, limiting: string | undefined, means: Record<string, number | null>) =>
    ({ id, class: "S2", mean_score: 60, limiting, rating_means: means }) as unknown as Parameters<typeof exampleZone>[0][number];
  it("never picks a zone held down by forest (the forest cap is not in the page maths) or a zone without ratings", () => {
    const z = exampleZone([zone(1, "forest", { slope: 90 }), zone(2, undefined, {}), zone(3, "slope", { slope: 70, ph: 90 })]);
    expect(z?.id).toBe(3);
    expect(exampleZone([zone(1, "forest", { slope: 90 })])).toBeUndefined();
    expect(exampleZone([])).toBeUndefined();
  });
  it("throws (the page shows its not-loaded state) when no zone can be explained", () => {
    expect(() => agriNumbersV2("jabuka", { leptosol: null })).toThrow();
    expect(() => agriSteps("jabuka", "Jabuka", "Bar", { zones: [] } as unknown as Parameters<typeof agriSteps>[3], [])).toThrow();
  });
});

describe.skipIf(!hasV2)("racun live example, agriculture (model v2 files)", () => {
  const criteria = v2File("index.json").criteria;
  it("rebuilds the published zone index from its rating means and finds its class and limit", () => {
    for (const [crop, slug] of [["vinova_loza", "podgorica"], ["jabuka", "bijelo_polje"], ["maslina", "bar"], ["vinova_loza", "kolasin"]]) {
      const res = v2File(`${crop}/${slug}.json`);
      const z = exampleZone(res.zones);
      const k = agriNumbersV2(crop, z!.rating_means ?? {});
      // the map averages cell indices, the page indexes the averaged ratings: the two agree within a few points
      expect(Math.abs(k.index - z!.mean_score)).toBeLessThan(3);
      expect(k.cls === 1 ? "S1" : "S2").toBe(z!.class);
      if (k.ratingClass > 1) expect(k.minKey).toBe(z!.limiting);
      const steps = agriSteps(crop, crop, slug, res, criteria);
      expect(steps).toHaveLength(6);
      expect(JSON.stringify(steps)).not.toMatch(/undefined|NaN|—|S[123]|težin|prag 60/);
    }
  });
  it("picks a zone where the worst factor lowers the class when the file has one", () => {
    const z = exampleZone(v2File("jabuka/bijelo_polje.json").zones)!;
    expect(z.class).toBe("S2");
    expect(z.mean_score).toBeGreaterThan(75);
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

describe("racun live example, poslovna and voda", () => {
  const read = (f: string) => JSON.parse(readFileSync(fileURLToPath(new URL(`../../public/data/${f}`, import.meta.url)), "utf8"));
  const supply = read("location/supply.json");
  const cfg = { ...read("location/config.json"), supply, presence: read("location/presence.json") };
  const fs = addStreets(addSupply(decodeFeatures(read("location/features_r9/podgorica.json")), supply), read("location/streets_r9/podgorica.json"));
  const muni = fs.municipalities.indexOf("Podgorica");

  it("kafić: the parts add up to the value the ranking used", () => {
    const k = presenceNumbers(fs, cfg, "kafic", muni);
    const cell = scoreMunicipality(fs, cfg, "kafic", muni).find((s) => s.id === k.place.id)!;
    expect(k.b0 + k.parts.reduce((a, b) => a + b, 0)).toBeCloseTo(cell.value, 9);
    expect(presenceSteps(fs, cfg, "kafic", muni)).toHaveLength(4);
  }, 30_000);

  it("apoteka: D / (1 + E) is the value the ranking used", () => {
    const k = e2sfcaNumbers(fs, cfg, "apoteka", muni);
    expect(k.D / (1 + k.E)).toBeCloseTo(k.place.value, 9);
    expect(Math.abs(k.zones.reduce((a, z) => a + z.people, 0) - k.place.people)).toBeLessThanOrEqual(1);
    expect(e2sfcaSteps(fs, cfg, "apoteka", muni)).toHaveLength(5);
  }, 30_000);

  it("voda: Budva sea strip reads the same as the Voda page", () => {
    const s = read("water/series/m_budva.json");
    const k = waterNumbers(s);
    const r = readingAt(s, k.month, "ndci");
    expect(k.status.reading.standing).toBe(r.standing);
    expect((r.value! - k.med) / (1.4826 * k.mad)).toBeCloseTo(r.z!, 9);
    expect(waterSteps(s)).toHaveLength(5);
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
