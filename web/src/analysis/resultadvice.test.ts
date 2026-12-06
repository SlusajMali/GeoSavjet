import { describe, expect, it } from "vitest";
import type { Zone } from "../data/suitability";
import type { ParcelDay } from "./parcelday";
import type { ParcelWarning } from "./warnings";
import { frostYearsOfTen, suitableShare, weekRisk, weekWater } from "./resultadvice";

const day = (over: Partial<ParcelDay> = {}): ParcelDay =>
  ({ today: "2026-12-01", cropId: "vinova_loza", days7: [], warnings: { warnings: [], noRules: false, diseaseRules: true, disabled: [] }, irrigation: { kind: "none", skippedDays: 0, soilWaterShare: 1 }, frostNights: [], ensembleMembers: 0, gdd: null, ...over }) as ParcelDay;
const d = (date: string, rainMm: number | null, et0Mm: number | null) => ({ date, minC: 3, maxC: 12, rainMm, et0Mm, sunshineS: null, radiationMJ: null, past: false });

describe("suitableShare", () => {
  it("counts only scored cells", () => {
    expect(suitableShare(Uint8Array.from([255, 255, 70, 60, 59, 10]), 60)).toBe(50);
  });
  it("null without scores", () => expect(suitableShare(Uint8Array.from([255, 255]), 60)).toBeNull());
});

describe("weekRisk", () => {
  it("frost warning wins and skips past dates", () => {
    const w: ParcelWarning = { kind: "frost", level: "visoko", dates: ["2026-11-30", "2026-12-02"], source: "", extremeC: -3 };
    expect(weekRisk(day({ warnings: { warnings: [w], noRules: false, diseaseRules: true, disabled: [] } }))).toEqual({ kind: "frost", date: "2026-12-02", extremeC: -3 });
  });
  it("ensemble night from 20 %, strongest night", () => {
    const n = (date: string, share: number) => ({ date, members: 50, below: 0, share, soilFrost: false, sensitive: false });
    expect(weekRisk(day({ frostNights: [n("2026-12-02", 0.4), n("2026-12-03", 0.1), n("2026-12-04", 0.25)] }))).toEqual({ kind: "frostNight", date: "2026-12-02", share: 0.4 });
    expect(weekRisk(day({ frostNights: [n("2026-12-02", 0.1)] }))).toEqual({ kind: "none" });
  });
});

describe("weekWater", () => {
  it("sums days with both values", () => {
    const w = weekWater(day({ days7: [d("2026-12-01", 10, 1), d("2026-12-02", 12, 2), d("2026-12-03", null, 3)] }));
    expect(w).toEqual({ rainMm: 22, et0Mm: 3, dry: false });
  });
  it("dry only in season", () => {
    const days7 = [d("2026-07-01", 0, 5)];
    expect(weekWater(day({ days7 }))?.dry).toBe(true);
    expect(weekWater(day({ days7, irrigation: { kind: "offseason" } }))?.dry).toBe(false);
  });
  it("null without data", () => expect(weekWater(day({ days7: [d("2026-12-01", null, null)] }))).toBeNull());
});

describe("frostYearsOfTen", () => {
  const zone = { values: { late_frost_0401_pct: 28 } } as unknown as Zone;
  it("rounds to years of ten", () => expect(frostYearsOfTen(zone, { late_frost_0401: {} })).toEqual({ key: "late_frost_0401", years: 3 }));
  it("null without zone", () => expect(frostYearsOfTen(null, { late_frost_0401: {} })).toBeNull());
  it("model v2: the crop's own frost band in late_frost_pct, no window key", () => {
    const z = { class: "S2", limiting: "frost", values: { late_frost_pct: 46 } } as unknown as Zone;
    expect(frostYearsOfTen(z, {})).toEqual({ key: null, years: 5 });
  });
});
