import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { cellToLatLng, gridDisk, gridDiskDistances, latLngToCell } from "h3-js";
import { describe, expect, it } from "vitest";
import {
  addStreets,
  addSupply,
  fitLogit,
  presenceVector,
  baselineValue,
  bandOf,
  cellValue,
  confidenceOf,
  decodeFeatures,
  failedRules,
  FEW_PEOPLE,
  INCOMPLETE,
  leaveOneOut,
  percentiles,
  scoreMunicipality,
  topPlaces,
  zoneWeight,
  type BusinessType,
  type FeatureSet,
  type LocationConfig,
  type PresenceModel,
  type Streets,
  type RawFeatures,
  type Supply,
} from "./location";

const dataDir = fileURLToPath(new URL("../../public/data/location/", import.meta.url));
const configFile = fileURLToPath(new URL("../../../data-prep/config/business_types.json", import.meta.url));

const CATS = ["cafe", "pharmacy", "supermarket", "courier", "primary_school", "workplace"];
const FIELDS = ["land", "tree", "built", "slope", "bld", "lu_res", "lu_com", "lu_ind", "drive_m", "main_m", "no_truck", "heritage", "school_m"];
const GOOD: Record<string, number> = { land: 1, tree: 0, built: 0.3, slope: 2, bld: 5, lu_res: 0.5, lu_com: 0.2, lu_ind: 0, drive_m: 10, main_m: 100,
  no_truck: 0, heritage: 0, school_m: 500 };

const e2 = (over: Partial<BusinessType> = {}): BusinessType => ({
  label: "Apoteka", model: "e2sfca", reach_m: 1600, min_demand: 0, competitors: { pharmacy: 1 }, rules: ["land_half"], ...over,
});
const dens = (over: Partial<BusinessType> = {}): BusinessType => ({
  label: "Kafić", model: "density", reach_m: 800, min_demand: 0, competitors: { cafe: 1 }, rules: [], ...over,
});

function config(types: Record<string, BusinessType>, pharmacyRule = false, supply?: Supply): LocationConfig {
  return {
    categories: Object.fromEntries(CATS.map((c) => [c, {}])),
    rules: {
      land_half: { reason: "voda", any: [{ field: "land", min: 0.5 }] },
      settled: { reason: "nije naselje", any: [{ field: "lu_settled", min: 0.01 }, { field: "pop", min: 20 }] },
      open_land_1ha: { reason: "malo slobodnog", any: [{ field: "open_ha", min: 1 }] },
    },
    pharmacy_min_distance: { enabled: pharmacyRule, min_m: 400, reason: "blizu apoteke", note: "" },
    zone_weights: [1, 0.68, 0.22],
    completeness: { medium: 0.8, min: 0.5 },
    business_types: types,
    sources: {},
    supply,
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
  return decodeFeatures(raw);
}

const supplyOf = (share: number | null): Supply => ({ built: "", sources: {}, extra: {}, completeness: { pharmacy: { Test: { osm: 1, official: 2, share, basis: "" } } } });

describe("shipped config (round 9, 2026-11-18)", () => {
  it("apoteka, pošta and škola use E2SFCA with an official list; kafić, restoran and market the presence model", async () => {
    const real = JSON.parse(await readFile(configFile, "utf-8")) as LocationConfig;
    for (const k of ["apoteka", "posta", "skola"]) {
      expect(real.business_types[k].model).toBe("e2sfca");
      expect(real.business_types[k].official).toBeTruthy();
    }
    for (const k of ["kafic", "restoran", "market"]) {
      expect(real.business_types[k].model).toBe("presence");
      expect(real.business_types[k].official).toBeUndefined();
    }
    expect(real.business_types.skola.demand).toBe("kids");
    expect(real.business_types.posta.competitors).toEqual({ post_office: 1 });
    expect(real.zone_weights).toEqual([1, 0.68, 0.22]);
  });
});

describe("rules", () => {
  const cfg = config({ apoteka: e2({ rules: ["land_half", "settled"] }) });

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
    expect(cellValue(fs, fs.cells[0], "open_ha")).toBeGreaterThan(0.9);
    expect(cellValue(fs, fs.cells[0], "open_ha")).toBeLessThan(1.2);
  });

  it("the pharmacy distance rule only applies when switched on", () => {
    const near = gridDisk(home, 1).find((c) => c !== home)!;
    const cells = [{ id: home, pop: 500 }, { id: near, pop: 100, counts: { pharmacy: 1 } }];
    const off = features(cells);
    expect(failedRules(off, off.cells[0], config({ apoteka: e2() }, false), "apoteka")).toEqual([]);
    const on = features(cells);
    expect(failedRules(on, on.cells[0], config({ apoteka: e2() }, true), "apoteka")).toEqual(["pharmacy_min_distance"]);
  });

  it("a cell with fewer people in reach than min_demand is not ranked", () => {
    const fs = features([{ id: home, pop: 150 }]);
    const s = scoreMunicipality(fs, config({ apoteka: e2({ min_demand: 200 }) }), "apoteka", 0);
    expect(s[0].excluded).toEqual([FEW_PEOPLE]);
  });
});

describe("E2SFCA (apoteka, pošta, škola)", () => {
  const cfg = config({ apoteka: e2() });

  it("zone weights: three equal zones of the catchment, nothing beyond it", () => {
    expect(zoneWeight(0, 1600, [1, 0.68, 0.22])).toBe(1);
    expect(zoneWeight(800, 1600, [1, 0.68, 0.22])).toBe(0.68);
    expect(zoneWeight(1500, 1600, [1, 0.68, 0.22])).toBe(0.22);
    expect(zoneWeight(1601, 1600, [1, 0.68, 0.22])).toBe(0);
  });

  it("one place shared by 1000 residents in its own cell: 1000 residents per place", () => {
    const fs = features([{ id: home, pop: 1000, counts: { pharmacy: 1 } }]);
    expect(scoreMunicipality(fs, cfg, "apoteka", 0)[0].perPlace).toBeCloseTo(1000, 6);
  });

  it("two places in reach halve the residents per place", () => {
    const fs = features([{ id: home, pop: 1000, counts: { pharmacy: 2 } }]);
    expect(scoreMunicipality(fs, cfg, "apoteka", 0)[0].perPlace).toBeCloseTo(500, 6);
  });

  it("no place in reach: perPlace is null and a new place would serve everyone", () => {
    const fs = features(gridDisk(home, 1).map((id) => ({ id, pop: 100 })));
    const s = scoreMunicipality(fs, cfg, "apoteka", 0).find((c) => c.id === home)!;
    expect(s.perPlace).toBeNull();
    expect(s.places).toBe(0);
    expect(s.value).toBeCloseTo(700, 6); // 7 cells, all in the first zone (weight 1)
  });

  it("an under-served cell ranks above a well-served one with the same residents", () => {
    const far = gridDiskDistances(home, 20)[20][0];
    const fs = features([{ id: home, pop: 1000, counts: { pharmacy: 3 } }, { id: far, pop: 1000 }]);
    const s = scoreMunicipality(fs, cfg, "apoteka", 0);
    const a = s.find((c) => c.id === home)!, b = s.find((c) => c.id === far)!;
    expect(b.value).toBeGreaterThan(a.value);
    expect(b.score).toBeGreaterThan(a.score);
  });

  it("škola counts children, not residents", () => {
    const fs = features([{ id: home, pop: 5000, kids: 300, counts: { primary_school: 1 } }]);
    const c = config({ skola: e2({ demand: "kids", reach_m: 4000, competitors: { primary_school: 1 }, rules: [] }) });
    expect(scoreMunicipality(fs, c, "skola", 0)[0].perPlace).toBeCloseTo(300, 6);
  });

  it("official extra places are added to the cell they fall in", () => {
    const [lat, lon] = cellToLatLng(home);
    const supply: Supply = { ...supplyOf(1), extra: { pharmacy: [[lon, lat, "Montefarm"]] } };
    const fs = addSupply(features([{ id: home, pop: 1000, counts: { pharmacy: 1 } }]), supply);
    expect(fs.cells[0].cnt[CATS.indexOf("pharmacy")]).toBe(2);
    expect(scoreMunicipality(fs, cfg, "apoteka", 0)[0].perPlace).toBeCloseTo(500, 6);
    expect(fs.names[home].pharmacy).toEqual(["Montefarm"]);
    expect(describe_(fs, { ...cfg, supply }).breakdown.competitors).toMatchObject({ names: ["Montefarm"], official: true });
  });
});

function describe_(fs: FeatureSet, cfg: LocationConfig) {
  return topPlaces(scoreMunicipality(fs, cfg, "apoteka", 0), fs, cfg, "apoteka").places[0];
}

describe("density (kafić, restoran, market)", () => {
  it("residents within 800 m per existing place", () => {
    const fs = features([{ id: home, pop: 900, counts: { cafe: 3 } }]);
    const s = scoreMunicipality(fs, config({ kafic: dens() }), "kafic", 0)[0];
    expect(s.perPlace).toBe(300);
    expect(s.value).toBe(225); // 900 / (3 + 1): the ranking counts the new place too
  });
});

describe("percentile score (no saturation)", () => {
  it("mid-rank percentiles: only the best value is near 100, ties share", () => {
    expect(percentiles([1, 2, 3, 4])).toEqual([13, 38, 63, 88]);
    expect(percentiles([5, 5, 5, 5])).toEqual([50, 50, 50, 50]);
  });

  it("in a big opština at most a tenth of the ranked cells is in the top band", () => {
    const disk = gridDisk(home, 10);
    const fs = features(disk.map((id, i) => ({ id, pop: 50 + (i % 37) * 20, counts: i % 11 === 0 ? { pharmacy: 1 } : ({} as Record<string, number>) })));
    const s = scoreMunicipality(fs, config({ apoteka: e2() }), "apoteka", 0).filter((c) => !c.excluded.length);
    const top = s.filter((c) => bandOf(c.score) === "top").length;
    expect(top / s.length).toBeLessThanOrEqual(0.11);
    expect(s.filter((c) => c.score === 100).length / s.length).toBeLessThanOrEqual(0.01); // rounding only: was 31 % with the round 7 score
  });

  it("only cells of the chosen opština are ranked", () => {
    const other = gridDisk(home, 1)[1];
    const fs = features([{ id: home, pop: 500 }, { id: other, pop: 500, muni: 1 }]);
    expect(scoreMunicipality(fs, config({ apoteka: e2() }), "apoteka", 0).map((c) => c.id)).toEqual([home]);
  });
});

describe("completeness gate", () => {
  const types = { apoteka: e2({ official: "pharmacy" }), kafic: dens() };

  it("maps the share of the official list to a confidence level", () => {
    expect(confidenceOf(config(types, false, supplyOf(0.9)), "apoteka", "Test").level).toBe("srednja");
    expect(confidenceOf(config(types, false, supplyOf(0.6)), "apoteka", "Test").level).toBe("niska");
    expect(confidenceOf(config(types, false, supplyOf(0.3)), "apoteka", "Test").level).toBe("iskljuceno");
    expect(confidenceOf(config(types, false, supplyOf(0.9)), "kafic", "Test")).toEqual({ level: "niska", share: null });
  });

  it("switches the ranking off when OSM holds too little of the official list", () => {
    const fs = features(gridDisk(home, 1).map((id) => ({ id, pop: 300 })));
    const cfg = config(types, false, supplyOf(0.3));
    const s = scoreMunicipality(fs, cfg, "apoteka", 0);
    expect(s.every((c) => c.excluded.includes(INCOMPLETE))).toBe(true);
    const top = topPlaces(s, fs, cfg, "apoteka");
    expect(top.noGood).toBe(true);
    expect(top.confidence).toBe("iskljuceno");
  });
});

describe("topPlaces", () => {
  it("returns three spaced places with the typical residents per place, best first", () => {
    const big = gridDisk(home, 12);
    const peaks = new Set([big[0], big[200], big[400]]);
    const fs = features(big.map((id, i) => ({ id, pop: peaks.has(id) ? 3000 : 50, counts: i % 40 === 3 ? { pharmacy: 1 } : ({} as Record<string, number>) })));
    const cfg = config({ apoteka: e2() });
    const top = topPlaces(scoreMunicipality(fs, cfg, "apoteka", 0), fs, cfg, "apoteka", 3);
    expect(top.noGood).toBe(false);
    expect(top.places).toHaveLength(3);
    expect(top.places[0].value).toBeGreaterThanOrEqual(top.places[1].value);
    expect(top.typical).toBeGreaterThan(0);
    for (let i = 0; i < 3; i++)
      for (let j = i + 1; j < 3; j++) {
        const [a, b] = [cellToLatLng(top.places[i].id), cellToLatLng(top.places[j].id)];
        expect(Math.hypot((a[0] - b[0]) * 111, (a[1] - b[1]) * 82)).toBeGreaterThan(0.6);
      }
    expect(top.places[0].breakdown.band).toBe("top");
  });
});

describe("leaveOneOut and the population baseline", () => {
  it("removes the place itself before measuring its cell", () => {
    const cfg = config({ apoteka: e2() });
    const disk = gridDisk(home, 3);
    const withPlace = features(disk.map((id) => ({ id, pop: 200, counts: id === home ? { pharmacy: 1 } : ({} as Record<string, number>) })));
    const without = features(disk.map((id) => ({ id, pop: 200 })));
    const loo = leaveOneOut(withPlace, cfg, "apoteka", 0);
    expect(loo.places).toHaveLength(1);
    expect(loo.places[0].value).toBeCloseTo(scoreMunicipality(without, cfg, "apoteka", 0).find((c) => c.id === home)!.value, 6);
    expect(loo.places[0].baseline).toBe(baselineValue(withPlace, home));
  });

  it("removes one place by its category weight", () => {
    const cfg = config({ apoteka: e2({ competitors: { pharmacy: 0.5 } }) });
    const disk = gridDisk(home, 3);
    const one = features(disk.map((id) => ({ id, pop: 200, counts: id === home || id === disk[20] ? { pharmacy: 1 } : ({} as Record<string, number>) })));
    const rest = features(disk.map((id) => ({ id, pop: 200, counts: id === disk[20] ? { pharmacy: 1 } : ({} as Record<string, number>) })));
    const loo = leaveOneOut(one, cfg, "apoteka", 0).places.find((x) => x.id === home)!;
    expect(loo.value).toBeCloseTo(scoreMunicipality(rest, cfg, "apoteka", 0).find((c) => c.id === home)!.value, 6);
  });

  it("the baseline is residents within 1.6 km and nothing else", () => {
    const far = gridDiskDistances(home, 7)[7][0]; // about 2.4 km
    const fs = features([{ id: home, pop: 100, counts: { pharmacy: 5 } }, { id: gridDisk(home, 1)[1], pop: 50 }, { id: far, pop: 5000 }]);
    expect(baselineValue(fs, home)).toBe(150);
  });
});

describe("presence model", () => {
  it("fitLogit finds the feature that separates presence from background and ignores noise", () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const X: number[][] = [], y: number[] = [];
    for (let i = 0; i < 2000; i++) {
      const a = rnd() * 10, b = rnd() * 10;
      X.push([a, b]);
      y.push(rnd() < 1 / (1 + Math.exp(-(a - 5))) ? 1 : 0);
    }
    const fit = fitLogit(X, y);
    expect(fit.coef[0]).toBeGreaterThan(1.5);
    expect(Math.abs(fit.coef[1])).toBeLessThan(0.3);
  });

  it("addStreets appends the street fields, and cells missing from the file read as 0", () => {
    const home = latLngToCell(42.44, 19.26, 9);
    const other = gridDisk(home, 1)[1];
    const fs = addStreets(features([{ id: home, pop: 10 }, { id: other, pop: 10 }]), { fields: ["reach800", "btw1200", "parking", "market"], cells: { [home]: [120, 33, 2, 0] } });
    expect(cellValue(fs, fs.cells[0], "reach800")).toBe(120);
    expect(Number.isNaN(cellValue(fs, fs.cells[1], "reach800"))).toBe(true);
    expect(presenceVector(fs, { label: "K", model: "presence", reach_m: 800, min_demand: 0, competitors: { cafe: 1 }, rules: [] }, 1)[2]).toBe(0);
  });

  it("same-type places never change the presence features (no target leakage), other places do", () => {
    const k: BusinessType = { label: "K", model: "presence", reach_m: 800, min_demand: 0, competitors: { cafe: 1 }, rules: [] };
    const near = gridDisk(home, 1)[1];
    const vec = (counts: Record<string, number>) => presenceVector(features([{ id: home, pop: 10 }, { id: near, pop: 10, counts }]), k, 0);
    expect(vec({ cafe: 25 })).toEqual(vec({}));
    expect(vec({ workplace: 5 })).not.toEqual(vec({}));
  });
});

const hasData = existsSync(dataDir + "features_r9/podgorica.json") && existsSync(dataDir + "supply.json");
// the shipped-data tests read 1 to 2 MB files and score a whole opština: 30 s, so a busy machine does not fail them
describe.skipIf(!hasData)("shipped data", { timeout: 30_000 }, () => {
  it("every category used by a business type exists, and every rule id is defined", async () => {
    const real = JSON.parse(await readFile(dataDir + "config.json", "utf-8")) as LocationConfig;
    const known = new Set(Object.keys(real.categories));
    for (const [key, t] of Object.entries(real.business_types)) {
      for (const c of Object.keys(t.competitors)) expect(known.has(c), `${key} uses unknown category ${c}`).toBe(true);
      for (const r of t.rules) expect(real.rules[r], `${key} uses unknown rule ${r}`).toBeDefined();
    }
    expect(real.rules[FEW_PEOPLE]).toBeDefined();
    expect(real.rules[INCOMPLETE]).toBeDefined();
  });

  it("Podgorica kafić no longer saturates: under 1 % of the cells score 100", async () => {
    const supply = JSON.parse(await readFile(dataDir + "supply.json", "utf-8")) as Supply;
    const real = { ...(JSON.parse(await readFile(dataDir + "config.json", "utf-8")) as LocationConfig), supply };
    const presence = JSON.parse(await readFile(dataDir + "presence.json", "utf-8")) as PresenceModel;
    const streets = JSON.parse(await readFile(dataDir + "streets_r9/podgorica.json", "utf-8")) as Streets;
    const fs = addStreets(addSupply(decodeFeatures(JSON.parse(await readFile(dataDir + "features_r9/podgorica.json", "utf-8")) as RawFeatures), supply), streets);
    const pg = fs.municipalities.indexOf("Podgorica");
    const s = scoreMunicipality(fs, { ...real, presence }, "kafic", pg).filter((c) => !c.excluded.length);
    // owner report: an empty cell next to a road must not rank high on its own; top 10 % cells stand among buildings and other places
    const byId = new Map(fs.cells.map((c, i) => [c.id, i]));
    const top = s.filter((c) => c.score >= 90);
    const empty = top.filter((c) => { const x = presenceVector(fs, real.business_types.kafic, byId.get(c.id)!); return Math.expm1(x[0]) <= 5 && x[11] === 0; });
    expect(top.length).toBeGreaterThan(10);
    expect(empty.length).toBe(0);
    expect(s.length).toBeGreaterThan(100);
    expect(s.filter((c) => c.score === 100).length / s.length).toBeLessThanOrEqual(0.01); // rounding only: was 31 % with the round 7 score
    const ap = topPlaces(scoreMunicipality(fs, real, "apoteka", pg), fs, real, "apoteka", 3);
    expect(ap.places.length).toBe(3);
    expect(ap.confidence).toBe("niska"); // 56 OSM + 0 added of 87 official (Montefarm + private 2015 list): 0.66
  });
});
