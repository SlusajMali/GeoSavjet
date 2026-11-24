import { describe, expect, it } from "vitest";
import { CROP_WATER, type CropWater } from "./agro-params";
import { irrigationAdvice, kcOn, runBalance } from "./waterbalance";
import type { AgroDay, SeasonDay } from "../map/api";

const flat = (p = 0.5): CropWater => ({ kcIni: 1, kcMid: 1, kcEnd: 1, p, start: "03-01", lengths: [30, 60, 90, 30], source: "test" });
const TEST = { x: flat() }; // RAW = 0.5 * 1000 * 0.14 * 1.0 = 70 mm

const pad = (n: number) => String(n).padStart(2, "0");
const june = (from: number, to: number, rainMm = 0) =>
  Array.from({ length: to - from + 1 }, (_, i) => ({ date: `2026-06-${pad(from + i)}`, rainMm, et0Mm: 5 }));
const addD = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
/** 1 March to 31 May, wet enough that Dr stays 0, so the June tests start at field capacity as before. */
const spring: SeasonDay[] = Array.from({ length: 92 }, (_, i) => ({ date: addD("2026-03-01", i), minC: 10, maxC: 20, rainMm: 50, et0Mm: 5 }));
const season = (from: number, to: number, rainMm = 0): SeasonDay[] => [...spring, ...june(from, to, rainMm).map((d) => ({ ...d, minC: 10, maxC: 20 }))];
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
  it("Dr never above TAW", () => {
    const out = runBalance(Array.from({ length: 40 }, (_, i) => ({ date: addD("2026-06-01", i), rainMm: 0, et0Mm: 5 })), flat());
    expect(Math.max(...out.map((d) => d.drMm))).toBeCloseTo(140); // TAW = 1000 x 0.14 x 1.0
  });
  it("irrigation reduces Dr on its date, never below 0", () => {
    const irr = [{ date: "2026-06-02", mm: 7 }, { date: "2026-06-03", mm: 100 }];
    expect(runBalance(june(1, 3), flat(), irr).map((d) => d.drMm)).toEqual([5, 3, 0]);
  });
  it("a tap on a gap day carries to the next usable day", () => {
    const days = [{ date: "2026-06-01", rainMm: 0, et0Mm: 5 }, { date: "2026-06-03", rainMm: 0, et0Mm: 5 }];
    expect(runBalance(days, flat(), [{ date: "2026-06-02", mm: 7 }]).map((d) => d.drMm)).toEqual([5, 3]);
  });
  it("a tap lands on the next usable row, never an earlier one", () => {
    const days = [{ date: "2026-06-19", rainMm: 0, et0Mm: 5 }, { date: "2026-06-21", rainMm: 0, et0Mm: 5 }];
    expect(runBalance(days, flat(), [{ date: "2026-06-20", mm: 3 }]).map((d) => d.drMm)).toEqual([5, 7]);
  });
  it("a tap after the last row applies to the last row", () => {
    expect(runBalance(june(1, 2), flat(), [{ date: "2026-06-05", mm: 4 }]).map((d) => d.drMm)).toEqual([5, 6]);
  });
  it("accumulates ETc from Dr 0", () => {
    expect(runBalance(june(1, 3), flat()).map((d) => d.drMm)).toEqual([5, 10, 15]);
  });
});

describe("irrigationAdvice", () => {
  it("crossing on day 3", () => {
    // 11 archive days + today + 3 = 15 dry days x 5 mm = 75 > RAW 70; day before = 70, not above
    expect(irrigationAdvice("x", "2026-06-12", season(1, 11), fc(12, 19), TEST)).toMatchObject({ kind: "soon", inDays: 3, amountMm: 75, skippedDays: 0 });
  });
  it("today already past RAW", () => {
    expect(irrigationAdvice("x", "2026-06-20", season(1, 19), fc(20, 27), TEST)).toMatchObject({ kind: "now", amountMm: 100, skippedDays: 0 });
  });
  it("no crossing in a wet week", () => {
    expect(irrigationAdvice("x", "2026-06-12", season(1, 11), fc(12, 19, 6), TEST)).toMatchObject({ kind: "none", skippedDays: 0 });
  });
  it("forecast wins on overlap and null ET0 days are dropped", () => {
    const s = [...season(1, 11), { date: "2026-06-12", minC: 0, maxC: 0, rainMm: 0, et0Mm: null }];
    expect(irrigationAdvice("x", "2026-06-12", s, fc(12, 19), TEST)).toMatchObject({ kind: "soon", inDays: 3, amountMm: 75, skippedDays: 0 });
  });
  it("a forecast day with null rain does not overwrite the archive day", () => {
    const f = fc(12, 19);
    const s = season(1, 12);
    s[s.length - 1].rainMm = 60; // archive: a wet 12 June resets Dr
    f[0] = { ...f[0], rainMm: null };
    // without the overwrite: Dr 0 on 12 June, then 5 mm a day, 35 mm on 19 June: no crossing
    expect(irrigationAdvice("x", "2026-06-12", s, f, TEST)).toMatchObject({ kind: "none", skippedDays: 0 });
  });
  it("a mid-series gap is skipped and counted, Dr carries over it", () => {
    const s = season(1, 11).filter((d) => d.date !== "2026-06-05" && d.date !== "2026-06-06");
    // 9 usable dry June days before today, so 50 mm on 12 June, 70 on 16 June (not above RAW), 75 on 17 June
    expect(irrigationAdvice("x", "2026-06-12", s, fc(12, 19), TEST)).toMatchObject({ kind: "soon", inDays: 5, amountMm: 75, skippedDays: 2 });
  });
  it("unknown when the archive is missing, starts late or has too many holes", () => {
    expect(irrigationAdvice("x", "2026-06-12", [], fc(12, 19), TEST)).toMatchObject({ kind: "unknown" });
    const late = season(1, 11).filter((d) => d.date >= "2026-03-05");
    expect(irrigationAdvice("x", "2026-06-12", late, fc(12, 19), TEST).kind).toBe("unknown");
    expect(irrigationAdvice("x", "2026-06-12", season(1, 11).filter((d) => d.date >= "2026-03-04"), fc(12, 19), TEST).kind).not.toBe("unknown");
    const holey = season(1, 11).filter((d) => !["2026-05-01", "2026-05-02", "2026-05-03", "2026-05-04", "2026-05-05", "2026-05-06"].includes(d.date));
    expect(irrigationAdvice("x", "2026-06-12", holey, fc(12, 19), TEST)).toEqual({ kind: "unknown", skippedDays: 6 });
  });
  it("off-season edges", () => {
    for (const t of ["2026-03-15", "2026-10-01", "2026-03-01", "2026-10-31", "2026-11-01"]) {
      expect(irrigationAdvice("x", t, [], [], TEST)).toEqual({ kind: "offseason" });
    }
    for (const t of ["2026-04-01", "2026-09-30"]) {
      expect(irrigationAdvice("x", t, [], [], TEST).kind).not.toBe("offseason");
    }
  });
  it("watering today resets the now crossing (FAO-56 eq. 85 I term)", () => {
    // Dr 105 mm after today's ETc; 100 mm applied leaves 5, then 5 mm a day, 40 mm at most
    expect(irrigationAdvice("x", "2026-06-20", season(1, 19), fc(20, 27), TEST, [{ date: "2026-06-20", mm: 100 }])).toMatchObject({ kind: "none", skippedDays: 0 });
  });
  it("today with null ET0 still counts the tap", () => {
    const f = fc(20, 27);
    f[0] = { ...f[0], et0Mm: null };
    // today has no row, so the 20 June tap carries to the next usable row, 21 June: Dr 100 + 5 - 100 = 5, then 5 mm a day
    expect(irrigationAdvice("x", "2026-06-20", season(1, 19), f, TEST, [{ date: "2026-06-20", mm: 100 }])).toMatchObject({ kind: "none", skippedDays: 1 });
    expect(irrigationAdvice("x", "2026-06-20", season(1, 19), f, TEST)).toMatchObject({ kind: "soon", inDays: 1 });
  });
  it("irrigation on another date is applied on that date only", () => {
    expect(irrigationAdvice("x", "2026-06-20", season(1, 19), fc(20, 27), TEST, [{ date: "2026-06-30", mm: 100 }])).toMatchObject({ kind: "now" });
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
  it("soilWaterShare is 1 - Dr/TAW today and rises after a logged irrigation", () => {
    const dry = irrigationAdvice("x", "2026-06-20", season(1, 19), fc(20, 27), TEST) as { soilWaterShare: number };
    const wet = irrigationAdvice("x", "2026-06-20", season(1, 19), fc(20, 27), TEST, [{ date: "2026-06-20", mm: 40 }]) as { soilWaterShare: number };
    expect(dry.soilWaterShare).toBe(0.29); // Dr 100 of TAW 140
    expect(wet.soilWaterShare).toBe(0.57); // Dr 60 of TAW 140
  });
});
