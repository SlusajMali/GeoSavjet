import { describe, expect, it } from "vitest";
import { buildingHeight, dimOutside, findSettlements, footprintRing, joinFootprints, parseRoofFile, quantileBreaks, roofAspect, type RoofBuilding, type Settlement } from "./roofdata";

const ringArea = (r: number[][], lat: number) => {
  const kx = 111_320 * Math.cos((lat * Math.PI) / 180), ky = 111_320;
  let a = 0;
  for (let i = 0; i < r.length - 1; i++) a += r[i][0] * kx * r[i + 1][1] * ky - r[i + 1][0] * kx * r[i][1] * ky;
  return Math.abs(a / 2);
};

describe("roof data", () => {
  it("height: tag, else levels times 3 m, else 6 m", () => {
    expect(buildingHeight(11, 2)).toBe(11);
    expect(buildingHeight(null, 4)).toBe(12);
    expect(buildingHeight(null, null)).toBe(6);
    expect(buildingHeight(0, 0)).toBe(6);
  });

  it("whole-roof kWh is area times kWh per m2, null stays null", () => {
    const f = parseRoofFile({
      slug: "x", name: "X", kinds: ["house", "apartments", "other"], usable_roof_share: 0.4,
      fields: ["lon", "lat", "area_m2", "height_m", "levels", "azimuth_deg", "kind", "kwh_m2_year"],
      rows: [[19.2, 42.4, 100, null, 2, 30, 0, 110], [19.3, 42.5, 50, null, null, 0, 1, null]],
    });
    expect(f.buildings[0]).toMatchObject({ id: "r0", m2: 100, h: 6, kind: "house", kwh: 11000 });
    expect(f.buildings[1]).toMatchObject({ kind: "apartments", kwh: null, h: 6 });
  });

  it("footprint rectangle keeps the area", () => {
    for (const az of [0, 37, 90, 151]) {
      const r = footprintRing({ lon: 19.26, lat: 42.44, m2: 240, az });
      expect(r[0]).toEqual(r[4]);
      expect(ringArea(r, 42.44)).toBeGreaterThan(235);
      expect(ringArea(r, 42.44)).toBeLessThan(245);
    }
  });

  it("roof aspect: the slope facing nearest south, snapped to 45 degrees", () => {
    expect(roofAspect(90)).toBe(0); // ridge east-west, south slope
    expect(roofAspect(0)).toBe(-90); // ridge north-south: east and west slopes, east wins the tie
    expect(roofAspect(135)).toBe(45); // slope faces 225, south-west
    expect(roofAspect(45)).toBe(-45);
  });

  it("dim layer: one world polygon with a hole per settlement, forest holes come back as islands", () => {
    const sq = (x: number, y: number, d: number) => [[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]];
    const fc = dimOutside(
      { type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [sq(19, 42, 0.1), sq(19.02, 42.02, 0.01)] } }] },
      [18, 41, 21, 44],
    );
    expect(fc.features).toHaveLength(2);
    expect(fc.features[0].geometry.coordinates).toHaveLength(2);
  });

  it("settlement search ignores diacritics, prefix first, then size", () => {
    const l: Settlement[] = [
      { name: "Gornja Zagorič", municipality: "Podgorica", lon: 0, lat: 0, buildings: 9000 },
      { name: "Zagorič", municipality: "Podgorica", lon: 0, lat: 0, buildings: 10 },
      { name: "Žabljak", municipality: "Žabljak", lon: 0, lat: 0, buildings: 500 },
      { name: "Granica", municipality: null, lon: 0, lat: 0, buildings: 5 },
    ];
    expect(findSettlements(l, "zagoric").map((s) => s.name)).toEqual(["Zagorič", "Gornja Zagorič"]);
    expect(findSettlements(l, "zab")[0].name).toBe("Žabljak");
    expect(findSettlements(l, "", undefined, 1)[0].name).toBe("Gornja Zagorič");
  });

  it("join: polygon area, row kind and kWh per m2 (never scaled again), pieces with one id are one building", () => {
    const row: RoofBuilding = { id: "r0", lon: 19.26005, lat: 42.44005, m2: 999, h: 9, az: 0, kind: "house", kwhM2: 110, kwh: 109890 };
    const a = footprintRing({ lon: 19.2600, lat: 42.4400, m2: 100, az: 90 });
    const b = footprintRing({ lon: 19.2601, lat: 42.4400, m2: 50, az: 90 });
    const lone = footprintRing({ lon: 19.27, lat: 42.45, m2: 80, az: 0 });
    const far = footprintRing({ lon: 19.28, lat: 42.46, m2: 60, az: 0 });
    const j = joinFootprints([{ id: 7, rings: [a] }, { id: 7, rings: [b] }, { id: 7, rings: [b] }, { id: 8, rings: [lone], height: 4 }, { id: 7, rings: [far] }], [row]);
    expect(j.buildings.get("o7_2")?.m2).toBeLessThan(65); // same id far away is another building
    const one = j.buildings.get("o7")!;
    expect(one.m2).toBeGreaterThan(147);
    expect(one.m2).toBeLessThan(153);
    expect(one).toMatchObject({ kind: "house", h: 9, kwhM2: 110 });
    expect(one.kwh).toBe(Math.round(one.m2 * 110));
    expect(j.buildings.get("o8")).toMatchObject({ kind: "other", kwh: null, h: 4 });
    expect(j.fc.features).toHaveLength(4); // the duplicate piece from a neighbouring tile is dropped
  });

  it("quantile breaks: four rising limits for five classes, none for too few values", () => {
    const v = Array.from({ length: 100 }, (_, i) => (i + 1) * 1000);
    expect(quantileBreaks(v)).toEqual([21000, 41000, 61000, 81000]);
    expect(quantileBreaks([5, 5, 5, 5, 5, 5])).toEqual([0]);
    expect(quantileBreaks([1, 2])).toEqual([]);
    expect(quantileBreaks([NaN, 1, 2, 3, 4])).toEqual([]);
  });
});
