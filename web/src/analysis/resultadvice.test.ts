import { describe, expect, it } from "vitest";
import type { ParcelDay } from "./parcelday";
import type { ParcelWarning } from "./warnings";
import { weekRisk, weekWater } from "./resultadvice";

const day = (over: Partial<ParcelDay> = {}): ParcelDay =>
  ({ today: "2026-12-01", cropId: "vinova_loza", days7: [], warnings: { warnings: [], noRules: false, diseaseRules: true, disabled: [] }, irrigation: { kind: "none", skippedDays: 0, soilWaterShare: 1 }, frostNights: [], ensembleMembers: 0, gdd: null, ...over }) as ParcelDay;
const d = (date: string, rainMm: number | null, et0Mm: number | null) => ({ date, minC: 3, maxC: 12, rainMm, et0Mm, sunshineS: null, radiationMJ: null, past: false });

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

