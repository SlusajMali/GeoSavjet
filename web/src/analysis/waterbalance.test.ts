import { describe, expect, it } from "vitest";
import { CROP_WATER, type CropWater } from "./agro-params";
import { irrigationAdvice, kcOn, runBalance } from "./waterbalance";
import type { AgroDay, SeasonDay } from "../map/api";

const flat = (p = 0.5): CropWater => ({ kcIni: 1, kcMid: 1, kcEnd: 1, p, start: "03-01", lengths: [30, 60, 90, 30], source: "test" });
const TEST = { x: flat() }; // RAW = 0.5 * 1000 * 0.14 * 1.0 = 70 mm

const pad = (n: number) => String(n).padStart(2, "0");
const june = (from: number, to: number, rainMm = 0) =>
  Array.from({ length: to - from + 1 }, (_, i) => ({ date: `2026-06-${pad(from + i)}`, rainMm, et0Mm: 5 }));
const season = (from: number, to: number, rainMm = 0): SeasonDay[] => june(from, to, rainMm).map((d) => ({ ...d, minC: 10, maxC: 20 }));
const fc = (from: number, to: number, rainMm = 0): AgroDay[] =>
  june(from, to, rainMm).map((d) => ({ ...d, minC: 10, maxC: 20, sunshineS: null, radiationMJ: null, past: false }));

describe("runBalance", () => {
  it("rain under 0.2 x ET0 is ignored", () => {
    expect(runBalance([{ date: "2026-06-02", rainMm: 0.9, et0Mm: 5 }, { date: "2026-06-03", rainMm: 1.0, et0Mm: 5 }], flat())[0].peMm).toBe(0);
    expect(runBalance([{ date: "2026-06-03", rainMm: 1.0, et0Mm: 5 }], flat())[0].peMm).toBe(1);
  });
  it("Dr never below 0", () => {
    const out = runBalance([{ date: "2026-06-02", rainMm: 50, et0Mm: 5 }], flat());
    expect(out[0].drMm).toBe(0);
  });
  it("accumulates ETc from Dr 0", () => {
    expect(runBalance(june(1, 3), flat()).map((d) => d.drMm)).toEqual([5, 10, 15]);
  });
});

describe("irrigationAdvice", () => {
  it("crossing on day 3", () => {
    // 11 archive days + today + 3 = 15 dry days x 5 mm = 75 > RAW 70; day before = 70, not above
    expect(irrigationAdvice("x", "2026-06-12", season(1, 11), fc(12, 19), TEST)).toEqual({ kind: "soon", inDays: 3, amountMm: 75 });
  });
  it("today already past RAW", () => {
    expect(irrigationAdvice("x", "2026-06-20", season(1, 19), fc(20, 27), TEST)).toEqual({ kind: "now", amountMm: 100 });
  });
  it("no crossing in a wet week", () => {
    expect(irrigationAdvice("x", "2026-06-12", season(1, 11), fc(12, 19, 6), TEST)).toEqual({ kind: "none" });
  });
  it("forecast wins on overlap and null ET0 days are dropped", () => {
    const s = [...season(1, 11), { date: "2026-06-12", minC: 0, maxC: 0, rainMm: 0, et0Mm: null }];
    expect(irrigationAdvice("x", "2026-06-12", s, fc(12, 19), TEST)).toEqual({ kind: "soon", inDays: 3, amountMm: 75 });
  });
  it("off-season edges", () => {
    for (const t of ["2026-03-15", "2026-10-01", "2026-03-01", "2026-10-31", "2026-11-01"]) {
      expect(irrigationAdvice("x", t, [], [], TEST)).toEqual({ kind: "offseason" });
    }
    for (const t of ["2026-04-01", "2026-09-30"]) {
      expect(irrigationAdvice("x", t, [], [], TEST).kind).not.toBe("offseason");
    }
  });
  it("uskoro for orah", () => {
    expect(irrigationAdvice("orah", "2026-06-12", [], [])).toEqual({ kind: "uskoro" });
  });
});

describe("kcOn", () => {
  const w = CROP_WATER.vinova_loza; // start 04-01, lengths 30/60/40/80
  it("follows FAO-56 stages", () => {
    expect(kcOn("2026-04-01", w)).toBeCloseTo(w.kcIni);
    expect(kcOn("2026-03-15", w)).toBeCloseTo(w.kcIni);
    expect(kcOn("2026-05-31", w)).toBeCloseTo((w.kcIni + w.kcMid) / 2); // day 60 = 30 ini + 30 of 60 dev
    expect(kcOn("2026-07-15", w)).toBeCloseTo(w.kcMid); // day 105
    expect(kcOn("2026-12-01", w)).toBeCloseTo(w.kcEnd);
  });
});
