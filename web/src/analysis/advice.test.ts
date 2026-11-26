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
