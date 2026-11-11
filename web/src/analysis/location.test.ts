import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { cellToLatLng, gridDisk, gridDiskDistances, latLngToCell } from "h3-js";
import { describe, expect, it } from "vitest";
import {
  cellValue,
  coverageGaps,
  decodeFeatures,
  describe as describe2,
  failedRules,
  huffValues,
  leaveOneOut,
  scoreMunicipality,
  scoreOf,
  topPlaces,
  type BusinessType,
  type FeatureCell,
  type FeatureSet,
  type LocationConfig,
  type RawFeatures,
} from "./location";

const dataDir = fileURLToPath(new URL("../../public/data/location/", import.meta.url));
const configFile = fileURLToPath(new URL("../../../data-prep/config/business_types.json", import.meta.url));

const CATS = ["cafe", "pharmacy", "supermarket", "courier", "primary_school", "workplace"];
const FIELDS = ["land", "tree", "built", "slope", "bld", "lu_res", "lu_com", "lu_ind", "drive_m", "main_m", "no_truck", "heritage", "school_m",
  "r15_pop", "r15_shop", "r15_food", "r30_pop", "r30_shop", "r30_food"];
const GOOD: Record<string, number> = { land: 1, tree: 0, built: 0.3, slope: 2, bld: 5, lu_res: 0.5, lu_com: 0.2, lu_ind: 0, drive_m: 10, main_m: 100,
  no_truck: 0, heritage: 0, school_m: 500, r15_pop: 0, r15_shop: 0, r15_food: 0, r30_pop: 0, r30_shop: 0, r30_food: 0 };

const huffType = (over: Partial<BusinessType> = {}): BusinessType => ({
  label: "Apoteka", model: "huff", beta: 2, reach_m: 1600, competitors: { pharmacy: 1 }, rules: ["land_half"], ...over,
});

function config(types: Record<string, BusinessType>, pharmacyRule = false): LocationConfig {
  return {
    categories: Object.fromEntries(CATS.map((c) => [c, {}])),
    demand_components: {
      residents: { label: "Stanovnici", from: "pop", data: "procjena" },
      workers: { label: "Zaposleni", from: ["workplace"], data: "stvarni podaci" },
      shops: { label: "Radnje", from: ["supermarket"], data: "stvarni podaci" },
      food: { label: "Restorani", from: ["cafe"], data: "stvarni podaci" },
    },
    rules: {
      land_half: { reason: "voda", any: [{ field: "land", min: 0.5 }] },
      settled: { reason: "nije naselje", any: [{ field: "lu_settled", min: 0.01 }, { field: "pop", min: 20 }] },
      main_road_300: { reason: "daleko od puta", any: [{ field: "main_m", max: 300 }] },
      open_land_1ha: { reason: "malo slobodnog", any: [{ field: "open_ha", min: 1 }] },
    },
    pharmacy_min_distance: { enabled: pharmacyRule, min_m: 400, reason: "blizu apoteke", note: "" },
    business_types: types,
    sources: {},
  };
}

const home = latLngToCell(42.44, 19.26, 9);

interface Spec { id: string; pop?: number; kids?: number; counts?: Record<string, number>; f?: Record<string, number>; muni?: number }
function features(cells: Spec[], res: 8 | 9 = 9): FeatureSet {
  const raw: RawFeatures = {
    res, categories: CATS, fields: FIELDS, municipalities: ["Test", "Druga"], slugs: ["test", "druga"],
    muniTotals: [{ pop: 0, kids: 0, cnt: CATS.map(() => 0) }, { pop: 0, kids: 0, cnt: CATS.map(() => 0) }],
    census2023: [0, 0],
    cells: cells.map((c) => [c.id, c.muni ?? 0, c.pop ?? 0, c.kids ?? 0, CATS.map((k) => c.counts?.[k] ?? 0), FIELDS.map((k) => c.f?.[k] ?? GOOD[k])]),
    names: {},
  };
  for (const c of cells) {
    const t = raw.muniTotals[c.muni ?? 0];
    t.pop += c.pop ?? 0;
    t.kids += c.kids ?? 0;
    CATS.forEach((k, i) => (t.cnt[i] += c.counts?.[k] ?? 0));
  }
  return decodeFeatures(raw);
}

describe("shipped config (owner decision 2026-11-10: no judgment weights)", () => {
  it("no business type carries an AHP matrix or demand weights", async () => {
    const real = JSON.parse(await readFile(configFile, "utf-8")) as Record<string, unknown> & LocationConfig;
    for (const [k, t] of Object.entries(real.business_types)) {
      expect((t as unknown as Record<string, unknown>).ahp, `${k} ahp`).toBeUndefined();
      expect((t as unknown as Record<string, unknown>).demand, `${k} demand`).toBeUndefined();
    }
  });

  it("pošta replaced dostavna baza (2026-11-11): Huff residents, only existing post offices compete", async () => {
    const real = JSON.parse(await readFile(configFile, "utf-8")) as LocationConfig;
    expect(real.business_types.dostavna_baza).toBeUndefined();
    const t = real.business_types.posta;
    expect(t.label).toBe("Pošta");
    expect(t.model).toBe("huff");
    expect(t.competitors).toEqual({ post_office: 1 });
    expect(real.categories.post_office).toEqual({ amenity: ["post_office"] });
  });
});

describe("rules", () => {
  const cfg = config({ apoteka: huffType({ rules: ["land_half", "settled"] }) });

  it("removes a cell that is mostly water and names the reason", () => {
    const fs = features([{ id: home, pop: 500, f: { land: 0.3 } }]);
    expect(failedRules(fs, fs.cells[0], cfg, "apoteka")).toEqual(["land_half"]);
  });

  it("an 'any' rule passes when one of its conditions holds", () => {
    const fs = features([{ id: home, pop: 25, f: { lu_res: 0, lu_com: 0 } }]);
    expect(failedRules(fs, fs.cells[0], cfg, "apoteka")).toEqual([]);
    const empty = features([{ id: home, pop: 5, f: { lu_res: 0, lu_com: 0 } }]);
    expect(failedRules(empty, empty.cells[0], cfg, "apoteka")).toEqual(["settled"]);
  });

  it("open_ha is the open, non-forest, non-built land of the cell in hectares", () => {
    const fs = features([{ id: home, f: { land: 1, tree: 0.5, built: 0.4 } }]);
    // res 9 cell is about 10.5 ha, 10 % of it is open
    expect(cellValue(fs, fs.cells[0], "open_ha")).toBeGreaterThan(0.9);
    expect(cellValue(fs, fs.cells[0], "open_ha")).toBeLessThan(1.2);
  });

  it("the pharmacy distance rule only applies when switched on", () => {
    const near = gridDisk(home, 1).find((c) => c !== home)!;
    const cells = [{ id: home, pop: 500 }, { id: near, pop: 100, counts: { pharmacy: 1 } }];
    const off = features(cells);
    expect(failedRules(off, off.cells[0], config({ apoteka: huffType() }, false), "apoteka")).toEqual([]);
    const on = features(cells);
    expect(failedRules(on, on.cells[0], config({ apoteka: huffType() }, true), "apoteka")).toEqual(["pharmacy_min_distance"]);
  });
});

describe("huffValues", () => {
  const cfg = config({ apoteka: huffType() });

  it("a place with no competitors wins every resident within reach", () => {
    const fs = features(gridDisk(home, 2).map((id) => ({ id, pop: 100 })));
    const e = huffValues(fs, cfg, "apoteka", [home]);
    expect(e.get(home)).toBeCloseTo(1900, 3); // 19 cells within 2 rings, all within 1.6 km
  });

  it("an equal competitor in the same cell halves the customers there", () => {
    const fs = features([{ id: home, pop: 1000, counts: { pharmacy: 1 } }]);
    expect(huffValues(fs, cfg, "apoteka", [home]).get(home)).toBeCloseTo(500, 3);
  });

  it("a nearer competitor takes more customers than a farther one", () => {
    const rings = gridDiskDistances(home, 4);
    const near = rings[1][0], far = rings[4][0];
    const base = [{ id: home, pop: 1000 }];
    const a = huffValues(features([...base, { id: near, counts: { pharmacy: 1 } }]), cfg, "apoteka", [home]).get(home)!;
    const b = huffValues(features([...base, { id: far, counts: { pharmacy: 1 } }]), cfg, "apoteka", [home]).get(home)!;
    expect(a).toBeLessThan(b);
  });

  it("residents beyond the reach distance do not count", () => {
    const far = gridDiskDistances(home, 7)[7][0]; // about 2.4 km
    const fs = features([{ id: home, pop: 0, f: {} }, { id: far, pop: 5000 }]);
    expect(huffValues(fs, cfg, "apoteka", [home]).get(home)).toBe(0);
  });

  it("counts residents only: workplaces in the catchment do not change the number", () => {
    const t = huffType({ competitors: { cafe: 1 }, info_components: ["workers"] });
    const a = huffValues(features([{ id: home, pop: 1000, counts: { workplace: 10 } }]), config({ kafic: t }), "kafic", [home]).get(home);
    const b = huffValues(features([{ id: home, pop: 1000 }]), config({ kafic: t }), "kafic", [home]).get(home);
    expect(a).toBeCloseTo(1000, 6);
    expect(a).toBe(b);
  });

  it("shows workers in the catchment as a plain count, marked as not scored", () => {
    const t = huffType({ competitors: { cafe: 1 }, info_components: ["workers"] });
    const cfg2 = config({ kafic: t });
    const n = gridDisk(home, 1);
    const fs = features([{ id: n[0], pop: 1000, counts: { workplace: 7 } }, { id: n[1], pop: 200, counts: { workplace: 3 } }]);
    const s = scoreMunicipality(fs, cfg2, "kafic", 0, 500);
    const p = describe2(s.find((c) => c.id === n[0])!, fs, cfg2, "kafic", 500);
    const res = p.breakdown.components.find((c) => c.key === "residents")!;
    const wk = p.breakdown.components.find((c) => c.key === "workers")!;
    expect(res.scored).toBe(true);
    expect(res.value).toBe(1200);
    expect(wk.scored).toBe(false);
    expect(wk.value).toBe(10);
  });
});

describe("leaveOneOut", () => {
  it("removes the place itself before measuring its cell", () => {
    const cfg = config({ apoteka: huffType() });
    const disk = gridDisk(home, 3);
    const withPlace = features(disk.map((id) => ({ id, pop: 200, counts: id === home ? { pharmacy: 1 } : ({} as Record<string, number>) })));
    const without = features(disk.map((id) => ({ id, pop: 200 })));
    const loo = leaveOneOut(withPlace, cfg, "apoteka", 0);
    expect(loo.places).toHaveLength(1);
    expect(loo.places[0].value).toBeCloseTo(huffValues(without, cfg, "apoteka", [home]).get(home)!, 6);
    expect(loo.places[0].percentile).toBeGreaterThan(0.8);
    expect(loo.hitRate).toBe(1);
  });
});

describe("scoreOf", () => {
  it("50 is the Montenegrin median, 100 is twice it or more", () => {
    expect(scoreOf(1000, 1000)).toBe(50);
    expect(scoreOf(2000, 1000)).toBe(100);
    expect(scoreOf(5000, 1000)).toBe(100);
    expect(scoreOf(0, 1000)).toBe(0);
  });
});

describe("scoreMunicipality and topPlaces", () => {
  const cfg = config({ apoteka: huffType() });

  it("excluded cells score 0 and keep their reasons", () => {
    const fs = features([{ id: home, pop: 1000, f: { land: 0.2 } }, { id: gridDisk(home, 1)[1], pop: 1000 }]);
    const s = scoreMunicipality(fs, cfg, "apoteka", 0, 500);
    const wet = s.find((c) => c.id === home)!;
    expect(wet.excluded).toEqual(["land_half"]);
    expect(wet.score).toBe(0);
    expect(s.find((c) => c.id !== home)!.score).toBeGreaterThan(0);
  });

  it("only cells of the chosen opština are candidates", () => {
    const other = gridDisk(home, 1)[1];
    const fs = features([{ id: home, pop: 500 }, { id: other, pop: 500, muni: 1 }]);
    expect(scoreMunicipality(fs, cfg, "apoteka", 0, 500).map((c) => c.id)).toEqual([home]);
  });

  it("says honestly when no place reaches the Montenegrin median", () => {
    const fs = features(gridDisk(home, 1).map((id) => ({ id, pop: 10 })));
    const s = scoreMunicipality(fs, cfg, "apoteka", 0, 5000);
    const r = topPlaces(s, fs, cfg, "apoteka", 5000, 3);
    expect(r.noGood).toBe(true);
    expect(r.places).toHaveLength(0);
    expect(r.best?.ratio).toBeLessThan(0.85);
  });

  it("returns three spaced places with a breakdown, best first", () => {
    const big = gridDisk(home, 12);
    const peaks = new Set([big[0], big[200], big[400]]);
    const fs = features(big.map((id) => ({ id, pop: peaks.has(id) ? 3000 : 50, counts: id === big[3] ? { pharmacy: 1 } : ({} as Record<string, number>) })));
    const s = scoreMunicipality(fs, cfg, "apoteka", 0, 1000);
    const { places, noGood } = topPlaces(s, fs, cfg, "apoteka", 1000, 3);
    expect(noGood).toBe(false);
    expect(places).toHaveLength(3);
    expect(places[0].value).toBeGreaterThanOrEqual(places[1].value);
    for (let i = 0; i < 3; i++)
      for (let j = i + 1; j < 3; j++) {
        const [a, b] = [cellToLatLng(places[i].id), cellToLatLng(places[j].id)];
        expect(Math.hypot((a[0] - b[0]) * 111, (a[1] - b[1]) * 82)).toBeGreaterThan(0.6);
      }
    expect(places[0].breakdown.residents).toBeGreaterThan(0);
    expect(places[0].breakdown.verdict).toBe("iznad");
  });
});

describe("reach model (kept in the code; no shipped type uses it since 2026-11-11)", () => {
  const t: BusinessType = { label: "Dostavna baza", model: "reach", minutes: [15, 30], reach_minutes: 30, addresses: ["shops", "food"], competitors: { courier: 1 }, rules: ["main_road_300"] };
  const cfg = config({ dostavna_baza: t });

  it("counts delivery addresses (shops plus restaurants) reachable at the scored drive time, residents not scored", () => {
    const n = gridDisk(home, 1);
    const fs = features([
      { id: n[0], pop: 1000, f: { r15_pop: 600, r15_shop: 2, r15_food: 1, r30_pop: 90000, r30_shop: 40, r30_food: 25 } },
      { id: n[1], pop: 0, f: { main_m: 900, r30_shop: 400 } },
    ]);
    const s = scoreMunicipality(fs, cfg, "dostavna_baza", 0, 50);
    expect(s.find((c) => c.id === n[0])!.value).toBe(65);
    expect(s.find((c) => c.id === n[1])!.excluded).toEqual(["main_road_300"]);
    const fs15 = features([{ id: n[0], f: { r15_pop: 600, r15_shop: 2, r15_food: 1, r30_shop: 40, r30_food: 25 } }]);
    const s15 = scoreMunicipality(fs15, config({ dostavna_baza: { ...t, reach_minutes: 15 } }), "dostavna_baza", 0, 50);
    expect(s15[0].value).toBe(3);
  });

  it("the breakdown lists the counts, with reachable residents as information only", () => {
    const n = gridDisk(home, 1);
    const fs = features([{ id: n[0], f: { r15_pop: 600, r15_shop: 2, r15_food: 1, r30_pop: 90000, r30_shop: 40, r30_food: 25 } }]);
    const s = scoreMunicipality(fs, cfg, "dostavna_baza", 0, 50);
    const p = describe2(s[0], fs, cfg, "dostavna_baza", 50);
    const by = Object.fromEntries(p.breakdown.components.map((c) => [c.key, c]));
    expect(by.shops).toMatchObject({ value: 40, scored: true });
    expect(by.food).toMatchObject({ value: 25, scored: true });
    expect(by.residents).toMatchObject({ value: 90000, scored: false });
  });
});

describe("coverage model (škola)", () => {
  const t: BusinessType = { label: "Škola", model: "coverage", cover_m: 4000, min_kids: 1, competitors: { primary_school: 1 }, rules: [] };
  const cfg = config({ skola: t });

  it("counts only children who have no school within the cover distance", () => {
    const n = gridDisk(home, 1);
    const fs = features([
      { id: n[0], kids: 100, f: { school_m: 6000 } },
      { id: n[1], kids: 80, f: { school_m: 1000 } },
    ]);
    expect(coverageGaps(fs, cfg, "skola", [n[0]]).get(n[0])).toBe(100);
  });

  it("the greedy second pick does not count children the first already covers", () => {
    const rings = gridDiskDistances(home, 30);
    const a = home, b = rings[1][0], far = rings[30][0];
    const fs = features([
      { id: a, kids: 300, f: { school_m: 9000 } },
      { id: b, kids: 10, f: { school_m: 9000 } },
      { id: far, kids: 50, f: { school_m: 9000 } },
    ]);
    const s = scoreMunicipality(fs, cfg, "skola", 0, 40);
    const { places } = topPlaces(s, fs, cfg, "skola", 40, 2);
    expect(places[0].value).toBe(310);
    expect(places[1].value).toBe(50);
  });
});

const hasData = existsSync(dataDir + "features_r9/podgorica.json") && existsSync(dataDir + "benchmarks.json");
describe.skipIf(!hasData)("shipped data", () => {
  it("every category used by a business type exists, and every rule id is defined", async () => {
    const real = JSON.parse(await readFile(dataDir + "config.json", "utf-8")) as LocationConfig;
    const known = new Set(Object.keys(real.categories));
    for (const [key, t] of Object.entries(real.business_types)) {
      for (const c of Object.keys(t.competitors)) expect(known.has(c), `${key} uses unknown category ${c}`).toBe(true);
      for (const r of t.rules) expect(real.rules[r], `${key} uses unknown rule ${r}`).toBeDefined();
    }
  });

  it("scores Podgorica for an apoteka at res 9 and finds places with a breakdown", async () => {
    const real = JSON.parse(await readFile(dataDir + "config.json", "utf-8")) as LocationConfig;
    const bench = JSON.parse(await readFile(dataDir + "benchmarks.json", "utf-8")) as { types: Record<string, { median: number }> };
    const fs = decodeFeatures(JSON.parse(await readFile(dataDir + "features_r9/podgorica.json", "utf-8")) as RawFeatures);
    const pg = fs.municipalities.indexOf("Podgorica");
    const s = scoreMunicipality(fs, real, "apoteka", pg, bench.types.apoteka.median);
    const top = topPlaces(s, fs, real, "apoteka", bench.types.apoteka.median, 3);
    expect(top.places.length).toBeGreaterThan(0);
    expect(top.places[0].score).toBeGreaterThan(0);
  });
});

void ({} as FeatureCell);
