import { describe, expect, it } from "vitest";
import type { LakeSeries, MonthRecord } from "../../analysis/water";
import { fmt, monthLabel, monthLoc, monthsOf, plural, readingAt, readingSentence } from "./model";

const rec = (m: string, ndci: number | null, why: MonthRecord["why"] = {}): MonthRecord => ({
  m, ext: ndci === null ? null : 5, wf: null, ndci, red: ndci === null ? null : 0.02, scenes: 4, sceneExt: 2, sceneNdci: 2, px: 100, why,
});

function series(): LakeSeries {
  const months: MonthRecord[] = [];
  for (let y = 2019; y <= 2024; y++) for (let mo = 1; mo <= 12; mo++) months.push(rec(`${y}-${String(mo).padStart(2, "0")}`, -0.1 + ((y * 7 + mo) % 5) * 0.005));
  months.push(rec("2025-07", -0.02));
  months.push(rec("2025-08", null, { ndci: "oblaci", ext: "oblaci" }));
  return { id: "t", label: "Test", scale_m: 20, outer_km2: 2, months };
}

describe("readingAt", () => {
  it("compares with earlier years only", () => {
    const r = readingAt(series(), "2025-07", "ndci");
    expect(r.standing).toBe("znatno_vise");
    expect(r.baselineN).toBeGreaterThanOrEqual(6);
  });
  it("has no comparison in the first year", () => {
    const r = readingAt(series(), "2019-07", "ndci");
    expect(r.standing).toBe("nema_poredenja");
    expect(r.baselineN).toBe(0);
  });
  it("never fills a cloudy month", () => {
    const r = readingAt(series(), "2025-08", "ndci");
    expect(r.value).toBeNull();
    expect(r.reason).toBe("oblaci");
    expect(readingSentence("ndci", r)).toContain("Rupu ne popunjavamo");
  });
  it("copes with a month that is not in the series", () => {
    const r = readingAt(series(), "2031-01", "ext");
    expect(r.value).toBeNull();
    expect(r.rec).toBeNull();
  });
  it("never says safe or unsafe", () => {
    const text = (["ndci", "red", "ext"] as const).map((m) => readingSentence(m, readingAt(series(), "2025-07", m))).join(" ");
    expect(text).not.toMatch(/bezbjed|ispravn|opasn|zagađen|sigurn/i);
  });
});

describe("labels", () => {
  it("formats months and numbers the Bosnian way", () => {
    expect(monthLabel("2026-09")).toBe("septembar 2026.");
    expect(monthLoc("2026-09")).toBe("septembru 2026.");
    expect(monthLoc("2025-08")).toBe("avgustu 2025.");
    expect(fmt("ext", 7.9651)).toBe("7,97 km²");
    expect(fmt("ndci", -0.1134)).toBe("-0,113");
  });
  it("builds the month list", () => {
    expect(monthsOf([series()]).length).toBe(74);
  });
  it("uses the right plural", () => {
    expect(plural(1, "jezero", "jezera", "jezera")).toBe("1 jezero");
    expect(plural(3, "jezero", "jezera", "jezera")).toBe("3 jezera");
    expect(plural(11, "potok", "potoka", "potoka")).toBe("11 potoka");
  });
});
