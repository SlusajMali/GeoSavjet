import { describe, expect, it } from "vitest";
import type { KeyValue } from "../agent/history";
import { DIARY_CAP, balanceIrrigations, diaryKey, diaryStore, exportName, withIrrigations } from "./diary";

const mem = () => {
  const m = new Map<string, string>();
  const s: KeyValue = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
  return { m, s };
};
let t = 0;
const make = (s: KeyValue | null) => diaryStore(s, () => new Date(Date.UTC(2026, 10, 26, 10, 0, t++)), () => `e${t++}`);
const PARCEL = { id: "p1", name: "Gornja njiva", cropId: "vinova_loza", slug: "podgorica" };

describe("diaryStore", () => {
  it("adds, lists newest day first and survives a reload", () => {
    const { s } = mem();
    const d = make(s);
    d.add("p1", { date: "2026-11-20", kind: "obrada" });
    d.add("p1", { date: "2026-11-25", kind: "prskanje", note: "  jutro  ", product: "moj preparat", amount: { value: 2, unit: "l" }, areaShare: 0.5 });
    const list = make(s).list("p1");
    expect(list.map((e) => e.date)).toEqual(["2026-11-25", "2026-11-20"]);
    expect(list[0]).toMatchObject({ parcelId: "p1", note: "jutro", product: "moj preparat", amount: { value: 2, unit: "l" }, areaShare: 0.5 });
    expect(make(s).list("p2")).toEqual([]);
  });

  it("rejects bad input", () => {
    const d = make(mem().s);
    expect(d.add("p1", { date: "26.11.2026", kind: "obrada" })).toBeNull();
    expect(d.add("p1", { date: "2026-11-25", kind: "sijanje" as never })).toBeNull();
    expect(d.add("p1", { date: "2026-11-25", kind: "obrada", amount: { value: -1, unit: "l" } })).toBeNull();
    expect(d.add("p1", { date: "2026-11-25", kind: "obrada", areaShare: 2 })).toBeNull();
    expect(d.add("p1", { date: "2026-11-25", kind: "obrada", yieldKg: 5 })).toBeNull(); // yield is berba only
    expect(d.add("p1", { date: "2026-11-25", kind: "berba", yieldKg: 5 })).not.toBeNull();
    expect(d.list("p1")).toHaveLength(1);
  });

  it("cuts the note to 500 characters", () => {
    const d = make(mem().s);
    expect(d.add("p1", { date: "2026-11-25", kind: "obrada", note: "x".repeat(900) })!.note).toHaveLength(500);
  });

  it("updates and removes", () => {
    const d = make(mem().s);
    const e = d.add("p1", { date: "2026-11-25", kind: "obrada" })!;
    const u = d.update("p1", e.id, { note: "gotovo" })!;
    expect(u.note).toBe("gotovo");
    expect(u.updatedAt > e.updatedAt).toBe(true);
    expect(u.createdAt).toBe(e.createdAt);
    expect(d.remove("p1", e.id)).toBe(true);
    expect(d.list("p1")).toEqual([]);
  });

  it("stops at the cap", () => {
    const { m, s } = mem();
    const many = Array.from({ length: DIARY_CAP }, (_, i) => ({ id: `x${i}`, parcelId: "p1", date: "2026-11-01", kind: "obrada", createdAt: "a", updatedAt: "a" }));
    m.set(diaryKey("p1"), JSON.stringify(many));
    expect(make(s).add("p1", { date: "2026-11-25", kind: "obrada" })).toBeNull();
  });

  it("reports blocked storage and never throws", () => {
    const bad: KeyValue = { getItem: () => { throw new Error("x"); }, setItem: () => { throw new Error("x"); }, removeItem: () => { throw new Error("x"); } };
    const d = make(bad);
    expect(d.available()).toBe(false);
    expect(d.list("p1")).toEqual([]);
    expect(d.add("p1", { date: "2026-11-25", kind: "obrada" })).toBeNull();
    expect(make(null).available()).toBe(false);
    expect(make(mem().s).available()).toBe(true);
  });

  it("drops corrupt stored entries", () => {
    const { m, s } = mem();
    m.set(diaryKey("p1"), JSON.stringify([{ id: "a", parcelId: "p1", date: "2026-11-25", kind: "obrada", createdAt: "a", updatedAt: "a" }, { id: "b", kind: "nope" }, 5]));
    expect(make(s).list("p1").map((e) => e.id)).toEqual(["a"]);
    m.set(diaryKey("p1"), "{not json");
    expect(make(s).list("p1")).toEqual([]);
  });
});

describe("export and import", () => {
  it("round-trips and names the file", () => {
    const a = make(mem().s);
    a.add("p1", { date: "2026-11-25", kind: "berba", yieldKg: 120 });
    const doc = JSON.parse(a.exportJson(PARCEL));
    expect(doc).toMatchObject({ schema: 1, parcel: PARCEL });
    expect(doc.entries).toHaveLength(1);
    expect(exportName(PARCEL, "2026-11-26")).toBe("geosavjet-dnevnik-gornja-njiva-2026-11-26.json");
    expect(exportName({ ...PARCEL, name: undefined }, "2026-11-26")).toBe("geosavjet-dnevnik-parcela-2026-11-26.json");
    const b = make(mem().s);
    expect(b.importJson("p1", a.exportJson(PARCEL))).toEqual({ added: 1, updated: 0, skipped: 0 });
    expect(b.list("p1")[0]).toMatchObject({ kind: "berba", yieldKg: 120 });
  });

  it("merges by id, newer updatedAt wins, never deletes", () => {
    const d = make(mem().s);
    const keep = d.add("p1", { date: "2026-11-20", kind: "obrada" })!;
    const e = d.add("p1", { date: "2026-11-25", kind: "obrada", note: "stari" })!;
    const file = JSON.stringify({
      schema: 1,
      parcel: PARCEL,
      entries: [
        { ...e, note: "stariji", updatedAt: "2000-01-01T00:00:00.000Z" },
        { id: "n1", parcelId: "other", date: "2026-11-26", kind: "prskanje", createdAt: "2026-11-26T00:00:00Z", updatedAt: "2026-11-26T00:00:00Z" },
        { id: "bad", kind: "x" },
      ],
    });
    expect(d.importJson("p1", file)).toEqual({ added: 1, updated: 0, skipped: 1 });
    expect(d.list("p1").find((x) => x.id === e.id)!.note).toBe("stari"); // older file does not overwrite
    const newer = JSON.stringify({ schema: 1, parcel: PARCEL, entries: [{ ...e, note: "novi", updatedAt: "2099-01-01T00:00:00.000Z" }] });
    expect(d.importJson("p1", newer)).toEqual({ added: 0, updated: 1, skipped: 0 });
    const list = d.list("p1");
    expect(list.find((x) => x.id === e.id)!.note).toBe("novi");
    expect(list.find((x) => x.id === keep.id)).toBeTruthy();
    expect(list.find((x) => x.id === "n1")!.parcelId).toBe("p1"); // lands on the target parcel
  });

  it("rejects wrong files", () => {
    const d = make(mem().s);
    expect(d.importJson("p1", "nope")).toEqual({ error: "format" });
    expect(d.importJson("p1", JSON.stringify({ schema: 2, entries: [] }))).toEqual({ error: "schema" });
    expect(d.importJson("p1", JSON.stringify({ schema: 1, entries: "x" }))).toEqual({ error: "format" });
    expect(d.importJson("p1", "x".repeat(2_000_001))).toEqual({ error: "size" });
  });
});

describe("Zalio sam in the diary", () => {
  const irr = [{ date: "2026-11-24", mm: 20 }];
  it("shows as navodnjavanje entries without being stored", () => {
    const d = make(mem().s);
    d.add("p1", { date: "2026-11-25", kind: "obrada" });
    const all = withIrrigations("p1", d.list("p1"), irr);
    expect(all.map((e) => [e.date, e.kind])).toEqual([["2026-11-25", "obrada"], ["2026-11-24", "navodnjavanje"]]);
    expect(all[1].amount).toEqual({ value: 20, unit: "mm" });
    expect(d.list("p1")).toHaveLength(1);
  });
  it("water balance counts each mm once", () => {
    const d = make(mem().s);
    d.add("p1", { date: "2026-11-24", kind: "navodnjavanje", amount: { value: 10, unit: "mm" } });
    d.add("p1", { date: "2026-11-25", kind: "navodnjavanje", amount: { value: 3, unit: "l" } }); // no mm, ignored
    d.add("p1", { date: "2026-11-23", kind: "prskanje", amount: { value: 5, unit: "mm" } }); // not irrigation
    expect(balanceIrrigations(irr, d.list("p1"))).toEqual([{ date: "2026-11-24", mm: 30 }]);
    // the virtual entries must not be counted again when the whole merged list is passed
    expect(balanceIrrigations(irr, withIrrigations("p1", d.list("p1"), irr))).toEqual([{ date: "2026-11-24", mm: 30 }]);
  });
});
