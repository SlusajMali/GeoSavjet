import { describe, expect, it } from "vitest";
import type { Feature, Polygon } from "geojson";
import { emapaParcelLink, topParcels } from "./parcels";

const sq = (x: number, y: number, w: number): Polygon => ({
  type: "Polygon",
  coordinates: [[[x, y], [x + w, y], [x + w, y + w], [x, y + w], [x, y]]],
});
const parcel = (broj: string, g: Polygon): Feature<Polygon> => ({
  type: "Feature",
  geometry: g,
  properties: { Broj_parcele: broj, "Katastarska_opština": "KO X", "Opština": "Y", "Površina": 1 },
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
    expect(emapaParcelLink({ lat: 43.06, lng: 19.78, broj: "" }).endsWith("MTkyNjl8NDMwNjAwMDB8MTk3ODAwMDB8MTh8")).toBe(true);
  });
});

describe("topParcels", () => {
  // zone 0.002 deg square; A overlaps a quarter, B is inside (1/16 of zone), C is outside, D is a sliver
  const zone = sq(19, 43, 0.002);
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
    expect(r[0].ko).toBe("KO X");
    expect(r[0].point.lng).toBeGreaterThan(19.001);
    expect(r[0].link).toContain("https://emapa.me/?s=");
  });
  it("limits to n", () => {
    expect(topParcels(zone, [A, B], 1)).toHaveLength(1);
  });
});
