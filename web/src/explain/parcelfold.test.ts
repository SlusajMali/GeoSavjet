import { beforeEach, describe, expect, it } from "vitest";
import type { Feature, MultiPolygon, Polygon } from "geojson";
import { clearParcelCache, hitLine, parcelsNote, loadParcelState } from "./parcelfold";

const zone: MultiPolygon = { type: "MultiPolygon", coordinates: [[[[19.0, 42.0], [19.002, 42.0], [19.002, 42.002], [19.0, 42.002], [19.0, 42.0]]]] };
// L shape: the top-right quarter of the box is empty
const lZone: MultiPolygon = { type: "MultiPolygon", coordinates: [[[[19.0, 42.0], [19.002, 42.0], [19.002, 42.001], [19.0, 42.001], [19.0, 42.0]]], [[[19.0, 42.001], [19.001, 42.001], [19.001, 42.002], [19.0, 42.002], [19.0, 42.001]]]] };
const sq = (w: number, s: number, e: number, n: number, broj: string): Feature<Polygon> => ({
  type: "Feature",
  properties: { Broj_parcele: broj, "Površina": 1 },
  geometry: { type: "Polygon", coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] },
});
const reply = (status: number, body: unknown) => (async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status })) as unknown as typeof fetch;
// z16 tiles of the 19.0..19.002 x 42.0..42.002 zone: x 36408..36409, y 24 tiles around 42N (computed below)
const tileOf = (lng: number, lat: number) => { const n = 2 ** 16, r = (lat * Math.PI) / 180; return `${Math.floor(((lng + 180) / 360) * n)}/${Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n)}`; };
const ZONE_TILES = [...new Set([tileOf(19.0, 42.0), tileOf(19.002, 42.0), tileOf(19.0, 42.002), tileOf(19.002, 42.002)])];
const fc = (...features: Feature[]) => ({ type: "FeatureCollection", coverage: { z: 16, tiles: [...ZONE_TILES, "1/1"] }, features });
const fcPart = (...features: Feature[]) => ({ type: "FeatureCollection", coverage: { z: 16, tiles: [ZONE_TILES[0]] }, features });
const fcNoCov = (...features: Feature[]) => ({ type: "FeatureCollection", features });

beforeEach(clearParcelCache);

describe("hitLine", () => {
  it("uses the decimal comma", () => expect(hitLine({ overlapHa: 3.84, shareOfZone: 0.62 })).toBe("3,8 ha, 62% zone"));
  it("keeps tiny overlaps visible", () => expect(hitLine({ overlapHa: 0.02, shareOfZone: 0.004 })).toBe("0,02 ha, <1% zone"));
});

describe("parcelsNote", () => {
  it("matches the count", () => {
    expect([1, 2, 3, 4, 5].map(parcelsNote)).toEqual([null, "Dva preklapanja sa zonom.", "Tri preklapanja sa zonom.", "Četiri preklapanja sa zonom.", "Pet najvećih preklapanja sa zonom."]);
  });
});

describe("loadParcelState", () => {
  it("returns the overlapping parcels", async () => {
    const s = await loadParcelState("bar", zone, reply(200, fc(sq(19.0, 42.0, 19.001, 42.002, "12/3"), sq(30, 30, 31, 31, "far"))));
    expect(s.kind).toBe("hits");
    if (s.kind === "hits") expect(s.hits.map((h) => h.broj)).toEqual(["12/3"]);
  });
  it("measures against the real zone, not its bounding box", async () => {
    const inBox = sq(19.00105, 42.00105, 19.00195, 42.00195, "empty-corner");
    expect((await loadParcelState("bar", lZone, reply(200, fc(inBox)))).kind).toBe("none");
    const s = await loadParcelState("bar2", lZone, reply(200, fc(sq(19.0, 42.0, 19.002, 42.002, "big"))));
    if (s.kind === "hits") expect(s.hits[0].shareOfZone).toBeCloseTo(1, 1); else throw new Error("expected hits");
  });
  it("coverage: full is a normal list, partial is flagged, none or missing is none", async () => {
    const p = sq(19.0, 42.0, 19.001, 42.002, "1");
    const full = await loadParcelState("c1", zone, reply(200, fc(p)));
    expect(full.kind === "hits" && full.partial).toBe(false);
    if (ZONE_TILES.length > 1) {
      const part = await loadParcelState("c2", zone, reply(200, fcPart(p)));
      expect(part.kind === "hits" && part.partial).toBe(true);
    }
    expect((await loadParcelState("c3", zone, reply(200, { ...fc(p), coverage: { z: 16, tiles: ["1/1"] } }))).kind).toBe("none");
    expect((await loadParcelState("c4", zone, reply(200, fcNoCov(p)))).kind).toBe("none");
  });
  it("full coverage and no hits says there are no parcels", async () => {
    const s = await loadParcelState("e1", zone, reply(200, fc(sq(30, 30, 31, 31, "far"))));
    expect(s.kind === "none" && s.covered).toBe(true);
    expect((await loadParcelState("e2", zone, reply(200, fcNoCov(sq(30, 30, 31, 31, "far"))))).kind === "none").toBe(true);
    const n = await loadParcelState("e3", zone, reply(200, fcNoCov()));
    expect(n.kind === "none" && n.covered).toBe(false);
  });
  it("404 means no parcels yet, with an emapa link", async () => {
    const s = await loadParcelState("bar", zone, reply(404, ""));
    expect(s.kind).toBe("none");
    if (s.kind === "none") {
      expect(s.link).toMatch(/^https:\/\/emapa\.me\/\?s=/);
      const raw = atob(s.link.split("s=")[1].replace(/-/g, "+").replace(/_/g, "/"));
      expect(raw.split("|")).toEqual(["19269", "42001000", "19001000", "16"]); // no parcel id
    }
  });
  it("no overlap means none", async () => {
    expect((await loadParcelState("bar", zone, reply(200, fc(sq(30, 30, 31, 31, "far"))))).kind).toBe("none");
  });
  it("server error and bad JSON throw, and are not cached", async () => {
    await expect(loadParcelState("bar", zone, reply(500, ""))).rejects.toThrow();
    await expect(loadParcelState("bar", zone, reply(200, "<html>"))).rejects.toThrow();
    expect((await loadParcelState("bar", zone, reply(200, fc(sq(19.0, 42.0, 19.001, 42.002, "1"))))).kind).toBe("hits");
  });
  it("fetches once per municipality", async () => {
    let n = 0;
    const get = (async () => { n++; return new Response(JSON.stringify(fc())); }) as unknown as typeof fetch;
    await loadParcelState("bar", zone, get);
    await loadParcelState("bar", zone, get);
    expect(n).toBe(1);
  });
});
