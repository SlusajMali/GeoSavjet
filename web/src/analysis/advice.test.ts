import { describe, expect, it } from "vitest";
import type { AgroDay } from "../map/api";
import type { Zone } from "../data/suitability";
import { pickMainRisk, workDays } from "./advice";

describe("pickMainRisk (limiting = criterion id of the build)", () => {
  const v2 = (limiting: string | null, cls: "S1" | "S2" = "S2", values: Record<string, number | null> = {}): Zone =>
    ({ class: cls, limiting, rating_means: { slope: 70 }, values }) as unknown as Zone;
  it("maps the limiting criterion to its advice kind and keeps the id", () => {
    expect(pickMainRisk(v2("frost", "S2", { late_frost_pct: 34 }))).toEqual({ kind: "frost", value: 34, id: "frost" });
    expect(pickMainRisk(v2("chill", "S2", { chill_cp_p10: 31 }))).toEqual({ kind: "chill", value: 31, id: "chill" });
    const kinds = ["chill_hours", "precip", "precip_season", "ph", "rock", "leptosol", "slope", "elevation", "aspect", "forest", "cold", "abs_min", "warmth", "gdd", "summer", "precip_sep", "humidity"]
      .map((id) => pickMainRisk(v2(id)).kind);
    expect(kinds).toEqual(["chill", "water", "water", "soil", "stone", "stone", "slope", "elevation", "aspect", "forest", "other", "other", "other", "other", "other", "other", "other"]);
  });
  it("an S1 zone without a limit has no risk; an S2 zone without one is unknown (no claim either way)", () => {
    expect(pickMainRisk(v2(null, "S1"))).toEqual({ kind: "none", value: null });
    expect(pickMainRisk(v2(null, "S2"))).toEqual({ kind: "unknown", value: null });
  });
  it("an S1 zone whose limit is rated 85 or more has no risk (the card hides that limit, owner rule 2026-12-07)", () => {
    const s1 = (r: number) => ({ class: "S1", limiting: "slope", rating_means: { slope: r }, values: {} }) as unknown as Zone;
    expect(pickMainRisk(s1(94))).toEqual({ kind: "none", value: null });
    expect(pickMainRisk(s1(84.9)).kind).toBe("slope");
  });
  it("null zone gives none; a zone without a class (not model v2) is unknown", () => {
    expect(pickMainRisk(null)).toEqual({ kind: "none", value: null });
    expect(pickMainRisk({ limiting: "slope" } as unknown as Zone)).toEqual({ kind: "unknown", value: null });
  });
});

const day = (date: string, o: Partial<AgroDay> = {}): AgroDay => ({ date, minC: 8, maxC: 20, rainMm: 0, et0Mm: 2, sunshineS: 0, radiationMJ: 0, past: false, ...o });
describe("workDays", () => {
  it("keeps dry, frost-free, not hot days", () => {
    const days = [day("2026-05-01"), day("2026-05-02", { rainMm: 2 }), day("2026-05-03", { maxC: 36 }), day("2026-05-04"), day("2026-05-05", { rainMm: null }), day("2026-05-06", { minC: -3 })];
    const nights = [{ date: "2026-05-04", members: 50, below: 20, share: 0.4, soilFrost: false, sensitive: true }];
    expect(workDays(days, nights)).toEqual(["2026-05-01"]);
  });
  it("a weak ensemble share does not block a day", () => {
    const nights = [{ date: "2026-05-01", members: 50, below: 2, share: 0.04, soilFrost: false, sensitive: true }];
    expect(workDays([day("2026-05-01")], nights)).toEqual(["2026-05-01"]);
  });
});
