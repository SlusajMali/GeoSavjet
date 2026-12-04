import { describe, expect, it } from "vitest";
import type { Feature, MultiPolygon, Polygon } from "geojson";
import booleanPointInPolygon from "@turf/boolean-point-in-polygon";
import { emapaParcelLink, topParcels } from "./parcels";

const sq = (x: number, y: number, w: number): Polygon => ({
  type: "Polygon",
  coordinates: [[[x, y], [x + w, y], [x + w, y + w], [x, y + w], [x, y]]],
});
const parcel = (broj: string, g: Polygon): Feature<Polygon> => ({
  type: "Feature",
  geometry: g,
  properties: { Broj_parcele: broj, "Površina": 1 },
});

describe("emapaParcelLink", () => {
  it("round-trips base64url without padding", () => {
    const url = emapaParcelLink({ lat: 43.06, lng: 19.78, broj: "123/4" });
    const s = new URL(url).searchParams.get("s")!;
    expect(s).not.toMatch(/[=+/]/);
    const dec = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
    expect(dec).toBe("19269|43060000|19780000|18|123/4");
  });
  it("matches the recon example (no id)", () => {
    expect(emapaParcelLink({ lat: 43.06, lng: 19.78 }).endsWith("MTkyNjl8NDMwNjAwMDB8MTk3ODAwMDB8MTg")).toBe(true);
  });
});

describe("topParcels", () => {
  // zone 0.002 deg square; A overlaps a quarter, B is inside (1/16 of zone), C is outside, D is a sliver
  const zone: MultiPolygon = { type: "MultiPolygon", coordinates: [sq(19, 43, 0.002).coordinates] };
  const A = parcel("A", sq(19.001, 43.001, 0.002));
  const B = parcel("B", sq(19.0002, 43.0002, 0.0005));
  const C = parcel("C", sq(19.01, 43.01, 0.002));
  const D = parcel("D", sq(19.00199, 43.0, 0.001));
  it("ranks by overlap, drops outside and slivers", () => {
    const r = topParcels(zone, [B, C, D, A]);
    expect(r.map((h) => h.broj)).toEqual(["A", "B"]);
    expect(r[0].shareOfZone).toBeCloseTo(0.25, 2);
    expect(r[0].shareOfParcel).toBeCloseTo(0.25, 2);
    expect(r[1].shareOfParcel).toBeCloseTo(1, 5);
    expect(r[1].shareOfZone).toBeCloseTo(0.0625, 2);
    // 0.001 deg x 0.001 deg at 43N: 111.2 m x 81.4 m = 0.905 ha
    expect(r[0].overlapHa).toBeCloseTo(0.905, 1);
    expect(r[0].point.lng).toBeGreaterThan(19.001);
    expect(r[0].link).toContain("https://emapa.me/?s=");
  });
  it("skips features without polygon geometry", () => {
    const bad = { type: "Feature", properties: {}, geometry: { type: "GeometryCollection", geometries: [] } } as unknown as Feature<Polygon>;
    expect(topParcels(zone, [bad, A]).map((h) => h.broj)).toEqual(["A"]);
  });
  it("subtracts holes", () => {
    // parcel 0.002 square with a 0.001 hole inside the zone-covered part: left = 3/4 of the parcel
    const holed: Polygon = { type: "Polygon", coordinates: [sq(19, 43, 0.002).coordinates[0], [[19.0005, 43.0005], [19.0005, 43.0015], [19.0015, 43.0015], [19.0015, 43.0005], [19.0005, 43.0005]]] };
    const rect: MultiPolygon = { type: "MultiPolygon", coordinates: [[[[19, 43], [19.002, 43], [19.002, 43.002], [19, 43.002], [19, 43]]]] };
    const [h] = topParcels(rect, [parcel("H", holed)]);
    expect(h.shareOfZone).toBeCloseTo(0.75, 2);
  });
  it("pins outside the hole", () => {
    const holed: Polygon = { type: "Polygon", coordinates: [sq(19, 43, 0.002).coordinates[0], [[19.0005, 43.0005], [19.0005, 43.0015], [19.0015, 43.0015], [19.0015, 43.0005], [19.0005, 43.0005]]] };
    const [h] = topParcels(zone, [parcel("H", holed)]);
    expect(booleanPointInPolygon([h.point.lng, h.point.lat], holed, { ignoreBoundary: true })).toBe(true);
  });
  it("flags overlapping hits only", () => {
    const [x, y] = topParcels(zone, [parcel("X", sq(19, 43, 0.001)), parcel("Y", sq(19.0001, 43.0001, 0.001))]);
    expect([x.overlaps, y.overlaps]).toEqual([true, true]);
    expect(topParcels(zone, [A, B]).some((h) => h.overlaps)).toBe(false);
  });
  it("limits to n", () => {
    expect(topParcels(zone, [A, B], 1)).toHaveLength(1);
  });
});
