import { describe, expect, it } from "vitest";
import type { AgroDay } from "../map/api";
import type { Zone } from "../data/suitability";
import { pickMainRisk, workDays, type CropConfig } from "./advice";

const zone = (means: Record<string, number | null>, values: Record<string, number | null> = {}): Zone =>
  ({ factor_means: means, values }) as unknown as Zone;
const ALL_OK = { frost: 0.9, chill: 0.9, precip: 0.9, humidity: 0.9, soil: 0.9, slope: 0.9, elevation: 0.9, aspect: 0.9 };
const breskva: CropConfig = { late_frost_cap: { key: "late_frost_0401", min_share: 0.5, max_score: 50 } };

describe("pickMainRisk", () => {
  it("frost cap met wins over lower factors", () => {
    const z = zone({ ...ALL_OK, soil: 0.1 }, { late_frost_0401_pct: 62 });
    expect(pickMainRisk(z, breskva)).toEqual({ kind: "frost", value: 62 });
  });
  it("cap not met: lowest factor wins", () => {
    const z = zone({ ...ALL_OK, soil: 0.4, slope: 0.6 }, { late_frost_0401_pct: 20 });
    expect(pickMainRisk(z, breskva).kind).toBe("soil");
  });
  it("tie goes frost, chill, water, soil, slope, elevation, aspect", () => {
    expect(pickMainRisk(zone({ ...ALL_OK, aspect: 0.5, slope: 0.5, soil: 0.5 }), {}).kind).toBe("soil");
    expect(pickMainRisk(zone({ ...ALL_OK, aspect: 0.5, chill: 0.5, precip: 0.5 }), {}).kind).toBe("chill");
    expect(pickMainRisk(zone({ ...ALL_OK, humidity: 0.5, elevation: 0.5 }), {}).kind).toBe("water");
  });
  it("all factors at 0.8 or more gives none", () => {
    expect(pickMainRisk(zone(ALL_OK), {})).toEqual({ kind: "none", value: null });
  });
  it("null zone gives none", () => {
    expect(pickMainRisk(null, breskva)).toEqual({ kind: "none", value: null });
  });
});

describe("pickMainRisk on model v2 zones (limiting = criterion id of the build)", () => {
  const v2 = (limiting: string | null, cls: "S1" | "S2" = "S2", values: Record<string, number | null> = {}): Zone =>
    ({ class: cls, limiting, rating_means: { slope: 70 }, values }) as unknown as Zone;
  it("maps the limiting criterion to its advice kind and keeps the id", () => {
    expect(pickMainRisk(v2("frost", "S2", { late_frost_pct: 34 }), {})).toEqual({ kind: "frost", value: 34, id: "frost" });
    expect(pickMainRisk(v2("chill", "S2", { chill_cp_p10: 31 }), {})).toEqual({ kind: "chill", value: 31, id: "chill" });
    const kinds = ["chill_hours", "precip", "precip_season", "ph", "rock", "leptosol", "slope", "elevation", "aspect", "forest", "cold", "abs_min", "warmth", "gdd", "summer", "precip_sep", "humidity"]
      .map((id) => pickMainRisk(v2(id), {}).kind);
    expect(kinds).toEqual(["chill", "water", "water", "soil", "stone", "stone", "slope", "elevation", "aspect", "forest", "other", "other", "other", "other", "other", "other", "other"]);
  });
  it("an S1 zone without a limit has no risk; an S2 zone without one is unknown (no claim either way)", () => {
    expect(pickMainRisk(v2(null, "S1"), {})).toEqual({ kind: "none", value: null });
    expect(pickMainRisk(v2(null, "S2"), {})).toEqual({ kind: "unknown", value: null });
  });
  it("never reads the v1 factor means or late-frost cap of a v2 zone", () => {
    expect(pickMainRisk(v2("slope"), breskva).kind).toBe("slope");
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
