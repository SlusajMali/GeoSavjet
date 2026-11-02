import { gridDisk, latLngToCell, cellToLatLng } from "h3-js";
import { describe, expect, it } from "vitest";
import { scoreMunicipality, type FeatureSet, type LocationConfig } from "./location";
import { analyseSpot, circleOverlap, countInRing, countWithin, nearestOf, pointInRing, haversineM, normsOf, peopleWithin, roadAccess, type PointsData, type RoadsData } from "./spot";

const CATS = ["cafe", "restaurant", "school", "transit", "university"];
const type = { label: "Kafić", radius_m: 500, lambda: 0.6, pop: 1, attractors: { university: 300 }, competitors: { cafe: 1 } };
const cfg: LocationConfig = { categories: {}, business_types: { kafic: type } };
const home = latLngToCell(42.44, 19.26, 9);
const [hLat, hLon] = cellToLatLng(home);

const fs: FeatureSet = {
  res: 9,
  categories: CATS,
  municipalities: ["Test"],
  cells: gridDisk(home, 6).map((id) => ({ id, muni: 0, pop: id === home ? 600 : 50, cnt: CATS.map(() => 0), roadKm: 0 })),
  names: {},
};
const byId = new Map(fs.cells.map((c) => [c.id, c]));
const points: PointsData = {
  categories: CATS,
  points: {
    cafe: [[hLon, hLat, "Kod Sunca"], [hLon + 0.001, hLat, null], [hLon + 0.5, hLat, "Daleko"]],
    school: [[hLon, hLat + 0.002, "Škola"]],
    transit: [],
  },
};

describe("circleOverlap", () => {
  it("is the whole small circle when it sits inside, and zero when apart", () => {
    expect(circleOverlap(500, 100, 50)).toBeCloseTo(Math.PI * 100 * 100, 3);
    expect(circleOverlap(100, 100, 300)).toBe(0);
    const half = circleOverlap(100, 100, 100);
    expect(half).toBeGreaterThan(0);
    expect(half).toBeLessThan(Math.PI * 100 * 100);
  });
});

describe("countWithin", () => {
  it("counts only the places inside the circle, with the nearest and names", () => {
    const r = countWithin(points, ["cafe"], hLon, hLat, 300);
    expect(r.count).toBe(2);
    expect(r.nearestM).toBe(0);
    expect(r.names).toEqual(["Kod Sunca"]);
  });
  it("finds nothing in an empty category", () => {
    expect(countWithin(points, ["transit"], hLon, hLat, 800)).toEqual({ count: 0, nearestM: null, names: [] });
  });
});

describe("roadAccess", () => {
  const roads: RoadsData = { classes: ["primary"], lines: { primary: [[[hLon - 0.01, hLat + 0.001], [hLon + 0.01, hLat + 0.001]]] } };
  it("measures road length in the circle and the nearest distance", () => {
    const r = roadAccess(roads, hLon, hLat, 300);
    expect(r.nearestM).toBeGreaterThan(90);
    expect(r.nearestM).toBeLessThan(130);
    expect(r.km).toBeGreaterThan(0.1);
    expect(r.km).toBeLessThan(0.65);
  });
  it("has no road far away", () => {
    expect(roadAccess({ classes: ["primary"], lines: { primary: [] } }, hLon, hLat, 300)).toEqual({ km: 0, nearestM: null });
  });
});

describe("peopleWithin", () => {
  it("is null outside the loaded cells and grows with the radius", () => {
    expect(peopleWithin(fs, byId, 10, 40, 300)).toBeNull();
    const a = peopleWithin(fs, byId, hLon, hLat, 300)!;
    const b = peopleWithin(fs, byId, hLon, hLat, 800)!;
    expect(a).toBeGreaterThan(0);
    expect(b).toBeGreaterThan(a);
  });
});

describe("analyseSpot", () => {
  const withCafe: FeatureSet = { ...fs, cells: fs.cells.map((c) => ({ ...c, cnt: c.id === home ? [3, 0, 0, 0, 0] : c.cnt })) };
  const scored = scoreMunicipality(withCafe, cfg, "kafic", 0);
  const { norms, scoresByMuni } = normsOf(scored);
  const run = (lon: number, lat: number, radius = 500) =>
    analyseSpot({ fs: withCafe, byId: new Map(withCafe.cells.map((c) => [c.id, c])), type, points, roads: null, lon, lat, radius, norms, scoresByMuni });

  it("scores a spot on the same 0..100 scale and tells how many cells it beats", () => {
    const r = run(hLon, hLat);
    expect(r.score).not.toBeNull();
    expect(r.score!).toBeGreaterThanOrEqual(0);
    expect(r.score!).toBeLessThanOrEqual(100);
    expect(r.beats).not.toBeNull();
    expect(r.competitors.count).toBe(2);
    expect(r.schools.count).toBe(1);
  });
  it("matches the cell score at the cell centre within a few points", () => {
    const own = scored.find((s) => s.id === home)!;
    const r = run(hLon, hLat);
    expect(Math.abs(r.score! - own.score)).toBeLessThanOrEqual(12);
  });
  it("gives no score outside the loaded data instead of inventing one", () => {
    const r = run(10, 40);
    expect(r.score).toBeNull();
    expect(r.people).toBeNull();
    expect(r.muni).toBeNull();
  });
  it("distance helper is symmetric", () => {
    expect(haversineM([19, 42], [19.1, 42])).toBeCloseTo(haversineM([19.1, 42], [19, 42]), 6);
  });
});

describe("pointInRing, countInRing, nearestOf", () => {
  const ring: Array<[number, number]> = [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]];
  it("tells inside from outside", () => {
    expect(pointInRing(5, 5, ring)).toBe(true);
    expect(pointInRing(15, 5, ring)).toBe(false);
  });
  it("counts the places inside a ring and finds the nearest one", () => {
    const d: PointsData = { categories: ["cafe"], points: { cafe: [[5, 5, "A"], [50, 50, "B"], [1, 1, null]] } };
    expect(countInRing(d, ["cafe"], ring)).toBe(2);
    expect(countInRing(d, ["cafe"], [])).toBe(0);
    expect(nearestOf(d, ["cafe"], 2, 2)?.name).toBeNull();
    expect(nearestOf(d, ["nothing"], 2, 2)).toBeNull();
  });
});
