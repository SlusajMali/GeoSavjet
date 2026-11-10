import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { cellToLatLng, gridDisk, latLngToCell } from "h3-js";
import { describe, expect, it } from "vitest";
import {
  aspectName,
  decodeYield,
  isCandidate,
  parseFeatures,
  ramp,
  siteScore,
  summarizeMunicipality,
  topSites,
  type RawSolarFeatures,
  type SolarCell,
  type SolarConfig,
  type SolarFeatureSet,
} from "./solar";

const dataDir = fileURLToPath(new URL("../../public/data/solar/", import.meta.url));

const cfg: SolarConfig = {
  model: { system_loss: 0.14 },
  eligible: { max_slope_deg: 15, max_elevation_m: 1800, min_site_ha: 3 },
  site_score: {
    weights: { yield: 0.35, terrain: 0.15, landcover: 0.1, road: 0.15, grid: 0.15, settlement: 0.05, size: 0.05 },
    yield_kwh_kwp: { zero: 1000, full: 1450 },
    slope_deg: { full: 3, zero: 15 },
    north_facing_penalty: 0.5,
    landcover_factor: { bare: 1, grass: 1, shrub: 0.8, crop: 0.6 },
    road_m: { full: 100, zero: 3000 },
    grid_m: { full: 200, zero: 5000 },
    settlement_m: { full: 500, zero: 5000 },
    size_ha: { full: 10 },
    high_elevation: { from_m: 1200, to_m: 1800, max_penalty: 0.2 },
    min_gap_rings: 2,
  },
  confidence: { low_if_shade_loss_pct_over: 8, low_if_elevation_m_over: 1300, low_if_mean_slope_over: 10, low_if_eligible_ha_under: 5, yield_uncertainty_pct: 10 },
};

const home = latLngToCell(42.44, 19.26, 8);

function cell(over: Partial<SolarCell> = {}): SolarCell {
  return {
    id: home, muni: 0, yieldAll: 1400, shadeLossPct: 2, elevM: 100, eligibleHa: 20, yieldEligible: 1400, slopeDeg: 2, aspectDeg: 180,
    shares: { bare: 0, grass: 1, shrub: 0, crop: 0 }, roadM: 100, gridM: 200, settlementM: 500, settlementIdx: 0, builtHa: 0, ...over,
  };
}

function set(cells: SolarCell[]): SolarFeatureSet {
  return { res: 8, municipalities: ["Test", "Drugi"], places: ["Selo A"], cells };
}

describe("ramp", () => {
  it("is 1 at full, 0 at zero, linear between, in both directions", () => {
    expect(ramp(100, { full: 100, zero: 3000 })).toBe(1);
    expect(ramp(3000, { full: 100, zero: 3000 })).toBe(0);
    expect(ramp(5000, { full: 100, zero: 3000 })).toBe(0);
    expect(ramp(1550, { full: 100, zero: 3000 })).toBeCloseTo(0.5, 2);
    expect(ramp(1225, { zero: 1000, full: 1450 })).toBeCloseTo(0.5, 2);
    expect(ramp(900, { zero: 1000, full: 1450 })).toBe(0);
  });
});

describe("parseFeatures", () => {
  it("maps compact records to typed cells and keeps nulls for hexagons without eligible land", () => {
    const raw: RawSolarFeatures = {
      res: 8,
      fields: ["id", "muni", "yieldAll", "shadeLossPct", "elevM", "eligibleHa", "yieldEligible", "slopeDeg", "aspectDeg", "shareBare", "shareGrass", "shareShrub", "shareCrop", "roadM", "gridM", "settlementM", "settlementIdx", "builtHa"],
      municipalities: ["Test"],
      places: ["Selo A"],
      cells: [
        [home, 0, 1400, 2.5, 120, 20, 1410, 3.2, 170, 0.1, 0.7, 0.1, 0.1, 300, 900, 1200, 0, 4],
        ["8a1e6b5a8067fff", 0, 1300, 1, 50, 0, null, null, null, null, null, null, null, null, null, null, null, 9],
      ],
    };
    const fs = parseFeatures(raw);
    expect(fs.cells[0].shares).toEqual({ bare: 0.1, grass: 0.7, shrub: 0.1, crop: 0.1 });
    expect(fs.cells[0].roadM).toBe(300);
    expect(fs.cells[1].yieldEligible).toBeNull();
    expect(fs.cells[1].shares).toBeNull();
    expect(isCandidate(fs.cells[0], cfg)).toBe(true);
    expect(isCandidate(fs.cells[1], cfg)).toBe(false);
  });
});

describe("siteScore", () => {
  it("gives a perfect cell a score near 100 and keeps scores in 0..100", () => {
    expect(siteScore(cell(), cfg).score).toBeGreaterThanOrEqual(95);
    const worst = cell({ yieldEligible: 900, slopeDeg: 14, aspectDeg: 0, roadM: 9000, gridM: 20000, settlementM: 20000, eligibleHa: 3, elevM: 1700, shares: { bare: 0, grass: 0, shrub: 0, crop: 1 } });
    const s = siteScore(worst, cfg).score;
    expect(s).toBeGreaterThanOrEqual(0);
    expect(s).toBeLessThan(25);
  });
  it("is monotonic: more yield, flatter, nearer a road or a power line each raise the score", () => {
    const base = cell({ yieldEligible: 1250, slopeDeg: 6, roadM: 1000, gridM: 2000 });
    const b = siteScore(base, cfg).score;
    expect(siteScore(cell({ ...base, yieldEligible: 1350 }), cfg).score).toBeGreaterThan(b);
    expect(siteScore(cell({ ...base, slopeDeg: 3 }), cfg).score).toBeGreaterThan(b);
    expect(siteScore(cell({ ...base, roadM: 200 }), cfg).score).toBeGreaterThan(b);
    expect(siteScore(cell({ ...base, gridM: 300 }), cfg).score).toBeGreaterThan(b);
  });
  it("penalises north-facing slopes but not near-flat ground", () => {
    const south = siteScore(cell({ slopeDeg: 10, aspectDeg: 180 }), cfg).factors.terrain;
    const north = siteScore(cell({ slopeDeg: 10, aspectDeg: 0 }), cfg).factors.terrain;
    expect(north).toBeLessThan(south);
    expect(siteScore(cell({ slopeDeg: 1, aspectDeg: 0 }), cfg).factors.terrain).toBeGreaterThan(0.9);
  });
  it("rates farmland below grass and bare ground, and high ground below low ground", () => {
    const grass = siteScore(cell(), cfg).score;
    expect(siteScore(cell({ shares: { bare: 0, grass: 0, shrub: 0, crop: 1 } }), cfg).score).toBeLessThan(grass);
    expect(siteScore(cell({ elevM: 1700 }), cfg).score).toBeLessThan(grass);
  });
  it("refuses hexagons that are not candidates", () => {
    expect(() => siteScore(cell({ eligibleHa: 1 }), cfg)).toThrow();
  });
});

describe("topSites", () => {
  const ring = gridDisk(home, 6);
  const far = ring.filter((id) => id !== home);
  it("returns at most 3 sites, best first, never in neighbouring hexagons", () => {
    const cells = [cell({ id: home, yieldEligible: 1450 }), ...far.slice(0, 40).map((id, i) => cell({ id, yieldEligible: 1440 - i }))];
    const sites = topSites(set(cells), cfg, 0);
    expect(sites).toHaveLength(3);
    expect(sites[0].score).toBeGreaterThanOrEqual(sites[1].score);
    expect(sites[1].score).toBeGreaterThanOrEqual(sites[2].score);
    for (let i = 0; i < 3; i++)
      for (let j = i + 1; j < 3; j++) {
        const [a, b] = [cellToLatLng(sites[i].id), cellToLatLng(sites[j].id)];
        const km = Math.hypot((a[0] - b[0]) * 111, (a[1] - b[1]) * 82);
        expect(km).toBeGreaterThan(2);
      }
  });
  it("skips other municipalities and hexagons below the minimum size", () => {
    const cells = [cell({ id: home, eligibleHa: 2 }), cell({ id: far[0], muni: 1 })];
    expect(topSites(set(cells), cfg, 0)).toEqual([]);
    expect(topSites(set(cells), cfg, 1)).toHaveLength(1);
  });
  it("fills the breakdown: yield range, settlement name, dominant cover, uncertainty margin", () => {
    const s = topSites(set([cell({ shares: { bare: 0.1, grass: 0.2, shrub: 0.6, crop: 0.1 } })]), cfg, 0)[0];
    expect(s.kwhPerKwp).toBe(1400);
    expect(s.kwhRange).toEqual([1260, 1540]);
    expect(s.mwhPerHa).toBe(840);
    expect(s.settlementName).toBe("Selo A");
    expect(s.dominantCover).toBe("shrub");
    expect(s.lat).toBeCloseTo(42.44, 1);
  });
  it("sets confidence to niska with reasons for shaded, high, steep or small sites, else srednja", () => {
    const ok = topSites(set([cell()]), cfg, 0)[0];
    expect(ok.confidence).toBe("srednja");
    expect(ok.lowReasons).toEqual([]);
    const bad = topSites(set([cell({ shadeLossPct: 12, elevM: 1400, slopeDeg: 11, eligibleHa: 4 })]), cfg, 0)[0];
    expect(bad.confidence).toBe("niska");
    expect(bad.lowReasons).toEqual(["shade", "elevation", "slope", "small"]);
  });
  it("is deterministic when scores tie", () => {
    const cells = [cell({ id: far[0] }), cell({ id: far[20] }), cell({ id: far[40] })];
    expect(topSites(set(cells), cfg, 0).map((s) => s.id)).toEqual(topSites(set([...cells].reverse()), cfg, 0).map((s) => s.id));
  });
});

describe("summarizeMunicipality", () => {
  it("summarises yield and eligible land of one municipality", () => {
    const [a, b, c] = gridDisk(home, 1);
    const s = summarizeMunicipality(set([cell({ id: a, yieldAll: 1300, eligibleHa: 10 }), cell({ id: b, yieldAll: 1500, eligibleHa: 1 }), cell({ id: c, muni: 1 })]), cfg, 0);
    expect(s.hexagons).toBe(2);
    expect(s.candidates).toBe(1);
    expect(s.meanYield).toBe(1400);
    expect([s.minYield, s.maxYield]).toEqual([1300, 1500]);
    expect(s.eligibleHa).toBe(11);
  });
});

describe("helpers", () => {
  it("decodes the yield raster byte and the no-data value", () => {
    const meta = { base: 600, step: 4, nodata: 255 };
    expect(decodeYield(0, meta)).toBe(600);
    expect(decodeYield(200, meta)).toBe(1400);
    expect(decodeYield(255, meta)).toBeNull();
  });
  it("names compass directions in Bosnian", () => {
    expect(aspectName(0)).toBe("sjever");
    expect(aspectName(180)).toBe("jug");
    expect(aspectName(95)).toBe("istok");
    expect(aspectName(-10)).toBe("sjever");
    expect(aspectName(350)).toBe("sjever");
  });
});

// Checks on the real prepared files (skipped when the data has not been built).
const haveData = existsSync(dataDir + "features_r8.json") && existsSync(dataDir + "config.json");
describe.skipIf(!haveData)("real data", () => {
  it("ranks plausible sites for every municipality with a PVGIS-consistent yield level", async () => {
    const raw = JSON.parse(await readFile(dataDir + "features_r8.json", "utf8")) as RawSolarFeatures;
    const real = JSON.parse(await readFile(dataDir + "config.json", "utf8")) as SolarConfig;
    const fs = parseFeatures(raw);
    expect(fs.municipalities).toHaveLength(25);
    let withSites = 0;
    for (let m = 0; m < fs.municipalities.length; m++) {
      const sites = topSites(fs, real, m);
      if (sites.length > 0) withSites++;
      for (const s of sites) {
        expect(s.kwhPerKwp).toBeGreaterThan(900);
        expect(s.kwhPerKwp).toBeLessThan(1700);
        expect(s.slopeDeg).toBeLessThanOrEqual(real.eligible.max_slope_deg);
        expect(s.eligibleHa).toBeGreaterThanOrEqual(real.eligible.min_site_ha);
        expect(s.score).toBeGreaterThan(0);
        expect(s.score).toBeLessThanOrEqual(100);
      }
    }
    expect(withSites).toBeGreaterThanOrEqual(22);
  });
  it("shows the known north-south pattern: the coast yields more than the north", async () => {
    const raw = JSON.parse(await readFile(dataDir + "features_r8.json", "utf8")) as RawSolarFeatures;
    const real = JSON.parse(await readFile(dataDir + "config.json", "utf8")) as SolarConfig;
    const fs = parseFeatures(raw);
    const idx = (n: string) => fs.municipalities.indexOf(n);
    const mean = (n: string) => summarizeMunicipality(fs, real, idx(n)).meanYield;
    expect(mean("Ulcinj")).toBeGreaterThan(mean("Pljevlja"));
    expect(mean("Bar")).toBeGreaterThan(mean("Žabljak"));
    expect(mean("Podgorica")).toBeGreaterThan(mean("Berane"));
  });
  it("reports a published PVGIS check with a small error on the held-out places", async () => {
    const v = JSON.parse(await readFile(dataDir + "validation.json", "utf8"));
    expect(v.validation).toHaveLength(10);
    expect(v.validation_summary.mae_kwh_pct).toBeLessThan(8);
    expect(v.validation_summary.max_abs_err_kwh_pct).toBeLessThan(15);
  });
});
