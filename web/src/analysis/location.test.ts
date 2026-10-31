import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { cellToLatLng, gridDisk, latLngToCell } from "h3-js";
import { describe, expect, it } from "vitest";
import {
  catchmentRings,
  scoreMunicipality,
  topPlaces,
  type FeatureSet,
  type LocationConfig,
} from "./location";

const dataDir = fileURLToPath(new URL("../../public/data/location/", import.meta.url));

const CATS = ["cafe", "restaurant", "pharmacy", "clinic", "supermarket", "school", "university", "lodging", "attraction", "transit", "workplace", "shop_any", "courier"];
const cfg: LocationConfig = {
  categories: Object.fromEntries(CATS.map((c) => [c, {}])),
  business_types: {
    kafic: {
      label: "Kafić", radius_m: 500, lambda: 0.6, pop: 1,
      attractors: { university: 300 },
      competitors: { cafe: 1 },
    },
  },
};

const home = latLngToCell(42.44, 19.26, 8);
const cnt = (over: Record<string, number | undefined> = {}) => CATS.map((c) => over[c] ?? 0);

function features(cells: Array<{ id: string; pop: number; counts?: Record<string, number | undefined> }>): FeatureSet {
  return {
    res: 8,
    categories: CATS,
    municipalities: ["Test"],
    cells: cells.map((c) => ({ id: c.id, muni: 0, pop: c.pop, cnt: cnt(c.counts), roadKm: 0 })),
    names: {},
  };
}

describe("catchmentRings", () => {
  it("turns a radius in metres into rings of hexagons", () => {
    expect(catchmentRings(500, 8)).toBe(1);
    expect(catchmentRings(500, 9)).toBe(1);
    expect(catchmentRings(1500, 9)).toBe(4);
    expect(catchmentRings(4000, 9)).toBeGreaterThanOrEqual(11);
    expect(catchmentRings(4000, 9)).toBeLessThanOrEqual(13);
    expect(catchmentRings(100, 8)).toBe(0);
  });
});

describe("scoreMunicipality", () => {
  const ring = gridDisk(home, 3);

  it("scores the populated cell above an empty one", () => {
    const fs = features(ring.map((id) => ({ id, pop: id === home ? 1000 : 1 })));
    const scored = scoreMunicipality(fs, cfg, "kafic", 0);
    const at = (id: string) => scored.find((s) => s.id === id)!;
    expect(at(home).score).toBeGreaterThan(at(ring[ring.length - 1]).score);
    expect(at(home).demand).toBeGreaterThan(0);
  });

  it("a competitor in the cell lowers its score", () => {
    const plain = features(ring.map((id) => ({ id, pop: 500 })));
    const crowded = features(ring.map((id) => ({ id, pop: 500, counts: id === home ? { cafe: 4 } : {} })));
    const a = scoreMunicipality(plain, cfg, "kafic", 0).find((s) => s.id === home)!;
    const b = scoreMunicipality(crowded, cfg, "kafic", 0).find((s) => s.id === home)!;
    expect(b.competition).toBeGreaterThan(a.competition);
    expect(b.score).toBeLessThan(a.score);
  });

  it("attractors add demand in people-equivalents", () => {
    const base = features([{ id: home, pop: 100 }]);
    const withUni = features([{ id: home, pop: 100, counts: { university: 1 } }]);
    const a = scoreMunicipality(base, cfg, "kafic", 0)[0];
    const b = scoreMunicipality(withUni, cfg, "kafic", 0)[0];
    expect(b.demandRaw - a.demandRaw).toBeCloseTo(300, 5);
  });

  it("keeps scores inside 0..100 and ignores uninhabited cells as candidates", () => {
    const fs = features(ring.map((id) => ({ id, pop: id === home ? 800 : 0, counts: id === home ? { cafe: 10 } : {} })));
    const scored = scoreMunicipality(fs, cfg, "kafic", 0);
    for (const s of scored) {
      expect(s.score).toBeGreaterThanOrEqual(0);
      expect(s.score).toBeLessThanOrEqual(100);
    }
    expect(scored.every((s) => s.id === home)).toBe(true);
  });
});

describe("topPlaces", () => {
  it("returns three places that are not neighbours, best first", () => {
    const big = gridDisk(home, 8);
    const peaks = new Set([big[0], big[40], big[100]]);
    const fs = features(big.map((id) => ({ id, pop: peaks.has(id) ? 2000 : 200 })));
    const scored = scoreMunicipality(fs, cfg, "kafic", 0);
    const top = topPlaces(scored, fs, cfg, "kafic", 3);
    expect(top).toHaveLength(3);
    expect(top[0].score).toBeGreaterThanOrEqual(top[1].score);
    expect(top[1].score).toBeGreaterThanOrEqual(top[2].score);
    for (let i = 0; i < 3; i++)
      for (let j = i + 1; j < 3; j++) {
        const [a, b] = [cellToLatLng(top[i].id), cellToLatLng(top[j].id)];
        const km = Math.hypot((a[0] - b[0]) * 111, (a[1] - b[1]) * 82);
        expect(km).toBeGreaterThan(1.2);
      }
  });

  it("reports people, competitors, nearest distance and low confidence for thinly mapped places", () => {
    const disk = gridDisk(home, 2);
    const other = disk.find((c) => c !== home)!;
    const fs = features(disk.map((id) => ({ id, pop: 400, counts: id === other ? { cafe: 2 } : {} })));
    const scored = scoreMunicipality(fs, cfg, "kafic", 0);
    const [first] = topPlaces(scored, fs, cfg, "kafic", 1);
    expect(first.breakdown.peopleInCatchment).toBeGreaterThan(400);
    expect(first.breakdown.competitors.count).toBeGreaterThanOrEqual(0);
    expect(first.confidence).toBe("niska");
  });
});

describe("shipped data", () => {
  it("every category in the business types exists in the categories list", async () => {
    const real = JSON.parse(await readFile(dataDir + "config.json", "utf-8")) as LocationConfig;
    const known = new Set(Object.keys(real.categories));
    for (const [key, t] of Object.entries(real.business_types)) {
      for (const c of [...Object.keys(t.attractors), ...Object.keys(t.competitors)]) {
        expect(known.has(c), `${key} uses unknown category ${c}`).toBe(true);
      }
    }
  });

  it("scores Podgorica for a kafić at res 8 and finds three distinct places", async () => {
    const real = JSON.parse(await readFile(dataDir + "config.json", "utf-8")) as LocationConfig;
    const raw = JSON.parse(await readFile(dataDir + "features_r8.json", "utf-8"));
    const fs: FeatureSet = {
      res: 8, categories: raw.categories, municipalities: raw.municipalities, names: raw.names,
      cells: raw.cells.map((r: [string, number, number, number[], number]) => ({ id: r[0], muni: r[1], pop: r[2], cnt: r[3], roadKm: r[4] })),
    };
    const pg = fs.municipalities.indexOf("Podgorica");
    expect(pg).toBeGreaterThanOrEqual(0);
    const scored = scoreMunicipality(fs, real, "kafic", pg);
    const top = topPlaces(scored, fs, real, "kafic", 3);
    expect(top).toHaveLength(3);
    expect(top[0].score).toBeGreaterThan(0);
  });
});
