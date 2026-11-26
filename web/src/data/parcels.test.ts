import { describe, expect, it } from "vitest";
import type { KeyValue } from "../agent/history";
import { LEGACY_ID, LEGACY_KEY, MAX_PARCELS, PARCELS_KEY, parcelStore } from "./parcels";

const mem = () => {
  const m = new Map<string, string>();
  const s: KeyValue = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
  return { m, s };
};
const make = (s: KeyValue | null) => {
  let n = 0;
  return parcelStore(s, () => new Date("2026-11-22T10:00:00Z"), () => `u${++n}`);
};
const P = (lon: number, extra = {}) => ({ cropId: "vinova_loza", slug: "podgorica", lon, lat: 42.44, ...extra });

describe("parcelStore", () => {
  it("migrates the legacy record once", () => {
    const { m, s } = mem();
    m.set(LEGACY_KEY, JSON.stringify({ cropId: "vinova_loza", slug: "podgorica", lon: 19.26, lat: 42.44 }));
    const list = make(s).list();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: LEGACY_ID, cropId: "vinova_loza", slug: "podgorica", lon: 19.26, lat: 42.44 });
    expect(list[0].name).toBeUndefined();
    expect(m.has(LEGACY_KEY)).toBe(true);
    expect(make(s).list()).toHaveLength(1);
  });

  it("keeps several parcels and the active one", () => {
    const st = make(mem().s);
    const a = st.save(P(19.1))!, b = st.save(P(19.2))!;
    expect(st.list().map((p) => p.id)).toEqual([a.id, b.id]);
    st.setActive(a.id);
    expect(st.active()!.id).toBe(a.id);
    st.remove(a.id);
    expect(st.active()!.id).toBe(b.id);
  });

  it("save with an existing id updates in place, name trimmed and cut to 60", () => {
    const st = make(mem().s);
    const a = st.save(P(19.1))!;
    const u = st.save({ ...P(19.1), id: a.id, name: `  ${"x".repeat(80)}  ` })!;
    expect(u.id).toBe(a.id);
    expect(u.name).toBe("x".repeat(60));
    expect(st.list()).toHaveLength(1);
  });

  it("refuses past MAX_PARCELS", () => {
    const st = make(mem().s);
    for (let i = 0; i < MAX_PARCELS; i++) expect(st.save(P(19 + i / 1000))).not.toBeNull();
    expect(st.save(P(19.9))).toBeNull();
  });

  it("survives corrupt storage", () => {
    const { m, s } = mem();
    m.set(PARCELS_KEY, "{oops");
    expect(make(s).list()).toEqual([]);
    const ok = { id: "a", cropId: "maslina", slug: "s", lon: 19, lat: 42, createdAt: "t" };
    m.set(PARCELS_KEY, JSON.stringify([ok, { ...ok, id: "b", lon: null }, { ...ok, id: "c", cropId: undefined }]));
    expect(make(s).list().map((p) => p.id)).toEqual(["a"]);
    const none = make(null);
    expect(none.list()).toEqual([]);
    expect(none.save(P(19))).toBeNull();
    expect(none.active()).toBeNull();
  });

  it("rejects out-of-country points, long ids and odd crop ids", () => {
    const { m, s } = mem();
    const ok = { id: "a", cropId: "maslina", slug: "s", lon: 19, lat: 42, createdAt: "t" };
    m.set(PARCELS_KEY, JSON.stringify([
      ok, { ...ok, id: "b", lon: 18.3 }, { ...ok, id: "c", lat: 43.7 }, { ...ok, id: "x".repeat(65) },
      { ...ok, id: "d", cropId: "<img>" }, { ...ok, id: "e", cropId: "x" }, { ...ok, id: "y".repeat(64), lon: 20.4, lat: 41.8 },
    ]));
    expect(make(s).list().map((p) => p.id)).toEqual(["a", "y".repeat(64)]);
  });

  it("never throws when getItem throws", () => {
    const { s } = mem();
    s.getItem = () => { throw new Error("blocked"); };
    const st = make(s);
    expect(st.list()).toEqual([]);
    expect(st.active()).toBeNull();
  });

  it("a legacy migration that cannot be written keeps the same id", () => {
    const { m, s } = mem();
    m.set(LEGACY_KEY, JSON.stringify({ cropId: "vinova_loza", slug: "podgorica", lon: 19.26, lat: 42.44 }));
    s.setItem = () => { throw new Error("quota"); };
    const st = make(s);
    expect(st.list()[0].id).toBe(LEGACY_ID);
    expect(st.list()[0].id).toBe(LEGACY_ID);
    expect(st.get(LEGACY_ID)).not.toBeNull();
    expect(m.has(PARCELS_KEY)).toBe(false);
  });

  it("returns null when storage is full", () => {
    const { s } = mem();
    s.setItem = () => { throw new Error("quota"); };
    expect(make(s).save(P(19))).toBeNull();
  });

  it("export then import round-trips", () => {
    const st = make(mem().s);
    st.save(P(19.1)); st.save(P(19.2));
    const out = JSON.parse(st.exportJson());
    expect(out).toMatchObject({ schema: 1, exportedAt: "2026-11-22T10:00:00.000Z" });
    expect(out.parcels).toHaveLength(2);
    expect(make(mem().s).importJson(st.exportJson())).toEqual({ added: 2, updated: 0 });
  });

  it("import merges by id, never deletes", () => {
    const st = make(mem().s);
    const a = st.save(P(19.1))!, b = st.save(P(19.2))!;
    const file = JSON.stringify({ schema: 1, exportedAt: "x", parcels: [{ ...b, name: "Nova" }, { ...a, id: "c", lon: 19.3 }] });
    expect(st.importJson(file)).toEqual({ added: 1, updated: 1 });
    expect(st.list()).toHaveLength(3);
    expect(st.get(a.id)).not.toBeNull();
    expect(st.get(b.id)!.name).toBe("Nova");
  });

  it("import rejects bad files unchanged", () => {
    const { m, s } = mem();
    const st = make(s);
    st.save(P(19.1));
    const before = JSON.stringify([...m]);
    expect(st.importJson("not json")).toEqual({ error: "format" });
    expect(st.importJson(JSON.stringify({ schema: 2, parcels: [] }))).toEqual({ error: "schema" });
    expect(st.importJson("x".repeat(1_000_001))).toEqual({ error: "size" });
    expect(JSON.stringify([...m])).toBe(before);
  });

  it("never throws when uuid throws and nothing needs an id", () => {
    const boom = () => { throw new TypeError("no crypto"); };
    expect(parcelStore(mem().s, () => new Date(), boom).list()).toEqual([]);
  });

  it("save works with the default uuid when crypto.randomUUID is missing", () => {
    const orig = globalThis.crypto.randomUUID;
    Object.defineProperty(globalThis.crypto, "randomUUID", { value: undefined, configurable: true });
    try {
      const p = parcelStore(mem().s).save(P(19.1));
      expect(p?.id).toBeTruthy();
    } finally {
      Object.defineProperty(globalThis.crypto, "randomUUID", { value: orig, configurable: true });
    }
  });

  it("import checks schema before parcels and rejects all-invalid files untouched", () => {
    const { m, s } = mem();
    const st = make(s);
    st.save(P(19.1));
    const before = JSON.stringify([...m]);
    expect(st.importJson(JSON.stringify({ schema: 2 }))).toEqual({ error: "schema" });
    expect(st.importJson(JSON.stringify({ schema: 1, parcels: [{ junk: 1 }] }))).toEqual({ error: "schema" });
    expect(JSON.stringify([...m])).toBe(before);
  });

  it("find matches crop and coordinates", () => {
    const st = make(mem().s);
    const a = st.save(P(19.1))!;
    expect(st.find("vinova_loza", 19.1, 42.44)!.id).toBe(a.id);
    expect(st.find("maslina", 19.1, 42.44)).toBeNull();
  });

  it("addIrrigation: same date adds up, rounds, keeps entries sorted", () => {
    const st = make(mem().s);
    const a = st.save(P(19.1))!;
    expect(st.addIrrigation(a.id, "2026-07-02", 10.4)).toBe(true);
    expect(st.addIrrigation(a.id, "2026-07-01", 5)).toBe(true);
    expect(st.addIrrigation(a.id, "2026-07-02", 15)).toBe(true);
    expect(st.get(a.id)!.irrigations).toEqual([{ date: "2026-07-01", mm: 5 }, { date: "2026-07-02", mm: 25 }]);
  });

  it("addIrrigation returns false when the day total is already 200", () => {
    const st = make(mem().s);
    const a = st.save(P(19.1))!;
    expect(st.addIrrigation(a.id, "2026-07-01", 150)).toBe(true);
    expect(st.addIrrigation(a.id, "2026-07-01", 100)).toBe(true);
    expect(st.addIrrigation(a.id, "2026-07-01", 5)).toBe(false);
    expect(st.get(a.id)!.irrigations).toEqual([{ date: "2026-07-01", mm: 200 }]);
  });

  it("addIrrigation rejects bad mm, date and unknown id", () => {
    const st = make(mem().s);
    const a = st.save(P(19.1))!;
    for (const mm of [0, 0.4, -3, 201, NaN, Infinity]) expect(st.addIrrigation(a.id, "2026-07-01", mm)).toBe(false);
    expect(st.addIrrigation(a.id, "01.07.2026", 10)).toBe(false);
    expect(st.addIrrigation(a.id, "2026-11-23", 10)).toBe(false); // clock is 2026-11-22
    expect(st.addIrrigation(a.id, "2026-11-23", 10, "2026-11-23")).toBe(true);
    st.save({ ...P(19.1), id: a.id, irrigations: [] }); // reset
    expect(st.addIrrigation("nope", "2026-07-01", 10)).toBe(false);
    expect(st.get(a.id)!.irrigations).toEqual([]);
  });

  it("addIrrigation keeps at most 400 entries and returns false on blocked storage", () => {
    const st = make(mem().s);
    const a = st.save(P(19.1))!;
    for (let i = 0; i < 401; i++) st.addIrrigation(a.id, new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10), 1);
    const list = st.get(a.id)!.irrigations!;
    expect(list).toHaveLength(400);
    expect(list[0].date).toBe("2025-01-02");
    const { m, s } = mem();
    const st2 = make(s);
    const b = st2.save(P(19.1))!;
    s.setItem = () => { throw new Error("full"); };
    expect(st2.addIrrigation(b.id, "2026-07-01", 5)).toBe(false);
    expect(m.size).toBe(1);
  });

  it("save keeps irrigations, export and import round-trip them", () => {
    const st = make(mem().s);
    const a = st.save(P(19.1))!;
    st.addIrrigation(a.id, "2026-07-01", 12);
    st.save({ ...P(19.1), id: a.id, name: "x" });
    expect(st.get(a.id)!.irrigations).toEqual([{ date: "2026-07-01", mm: 12 }]);
    const other = make(mem().s);
    expect(other.importJson(st.exportJson())).toEqual({ added: 1, updated: 0 });
    expect(other.get(a.id)!.irrigations).toEqual([{ date: "2026-07-01", mm: 12 }]);
  });

  it("import rejects records with bad irrigations", () => {
    const st = make(mem().s);
    const doc = (irrigations: unknown) => JSON.stringify({ schema: 1, exportedAt: "x", parcels: [{ id: "a", createdAt: "2026-01-01", ...P(19.1), irrigations }] });
    for (const bad of [[{ date: "2026-07-01", mm: 500 }], [{ date: "bad", mm: 5 }], [{ date: "2026-07-01", mm: 2.5 }], "x", [null]]) {
      expect(st.importJson(doc(bad))).toEqual({ error: "schema" });
    }
    expect(st.list()).toHaveLength(0);
  });

  it("an old record without irrigations still loads", () => {
    const { m, s } = mem();
    m.set(PARCELS_KEY, JSON.stringify([{ id: "o", createdAt: "2026-01-01", ...P(19.1) }]));
    expect(make(s).list()).toHaveLength(1);
    expect(make(s).get("o")!.irrigations).toBeUndefined();
  });

  it("removeIrrigation subtracts one tap and keeps the rest of the day", () => {
    const st = make(mem().s);
    const p = st.save(P(19.26))!;
    st.addIrrigation(p.id, "2026-05-19", 20, "2026-05-19");
    st.addIrrigation(p.id, "2026-05-19", 25, "2026-05-19");
    expect(st.removeIrrigation(p.id, "2026-05-19", 25)).toBe(true);
    expect(st.get(p.id)!.irrigations).toEqual([{ date: "2026-05-19", mm: 20 }]);
    expect(st.removeIrrigation(p.id, "2026-05-19", 20)).toBe(true);
    expect(st.get(p.id)!.irrigations).toEqual([]);
  });

  it("removeIrrigation is false for an unknown day, a bad id or blocked storage", () => {
    const st = make(mem().s);
    const p = st.save(P(19.26))!;
    st.addIrrigation(p.id, "2026-05-19", 20, "2026-05-19");
    expect(st.removeIrrigation(p.id, "2026-05-18", 20)).toBe(false);
    expect(st.removeIrrigation("nope", "2026-05-19", 20)).toBe(false);
    expect(make(null).removeIrrigation("x", "2026-05-19", 20)).toBe(false);
  });

  it("removeIrrigation rejects a non-finite or sub-1 mm amount and a malformed date, and leaves the log alone", () => {
    const st = make(mem().s);
    const p = st.save(P(19.26))!;
    st.addIrrigation(p.id, "2026-05-19", 20, "2026-05-19");
    for (const mm of [NaN, Infinity, -Infinity, 0, 0.4, -5]) expect(st.removeIrrigation(p.id, "2026-05-19", mm)).toBe(false);
    expect(st.removeIrrigation(p.id, "19.5.2026", 20)).toBe(false);
    expect(st.get(p.id)!.irrigations).toEqual([{ date: "2026-05-19", mm: 20 }]);
  });
});

describe("polygon", () => {
  const sq = [[19.2, 42.4], [19.201, 42.4], [19.201, 42.401], [19.2, 42.401]];
  it("old point records load unchanged and polygon is optional", () => {
    const st = make(mem().s);
    const a = st.save(P(19.1))!;
    expect(a.polygon).toBeUndefined();
    expect("polygon" in st.list()[0]).toBe(false);
  });
  it("saves, replaces, clears and keeps it through save() and export/import", () => {
    const { s } = mem();
    const st = make(s);
    const a = st.save(P(19.1))!;
    expect(st.setPolygon(a.id, sq as [number, number][])).toBe(true);
    expect(st.get(a.id)!.polygon).toEqual(sq);
    st.save({ ...P(19.1), id: a.id, name: "x" });
    expect(st.get(a.id)!.polygon).toEqual(sq);
    const other = make(mem().s);
    expect(other.importJson(st.exportJson())).toEqual({ added: 1, updated: 0 });
    expect(other.get(a.id)!.polygon).toEqual(sq);
    expect(st.setPolygon(a.id, null)).toBe(true);
    expect(st.get(a.id)!.polygon).toBeUndefined();
    expect(st.setPolygon("nope", sq as [number, number][])).toBe(false);
  });
  it("rejects 2 or 13 corners, outside bounds, bow-tie and huge area", () => {
    const st = make(mem().s);
    const a = st.save(P(19.1))!;
    const bad: number[][][] = [
      sq.slice(0, 2),
      Array.from({ length: 13 }, (_, i) => [19.2 + Math.cos(i) * 0.001, 42.4 + Math.sin(i) * 0.001]),
      [[19.2, 42.4], [19.201, 42.4], [25, 42.401]],
      [sq[0], sq[2], sq[1], sq[3]],
      [[19.0, 42.0], [20.0, 42.0], [20.0, 43.0], [19.0, 43.0]],
    ];
    for (const p of bad) expect(st.setPolygon(a.id, p as [number, number][])).toBe(false);
    expect(st.get(a.id)!.polygon).toBeUndefined();
  });
  it("a moved point loses the old outline, an unmoved one keeps it", () => {
    const st = make(mem().s);
    const a = st.save(P(19.2, { lat: 42.4 }))!;
    st.setPolygon(a.id, sq as [number, number][]);
    expect(st.save({ ...P(19.2, { lat: 42.4 }), id: a.id })!.polygon).toEqual(sq);
    expect(st.save({ ...P(19.3, { lat: 42.4 }), id: a.id })!.polygon).toBeUndefined();
  });
  it("an invalid stored polygon is dropped on load, the parcel stays", () => {
    const { m, s } = mem();
    m.set(PARCELS_KEY, JSON.stringify([{ id: "a", cropId: "vinova_loza", slug: "podgorica", lon: 19.1, lat: 42.4, createdAt: "x", polygon: [[19, 42], [19, 42.1]] }]));
    const l = make(s).list();
    expect(l).toHaveLength(1);
    expect(l[0].polygon).toBeUndefined();
  });
});
