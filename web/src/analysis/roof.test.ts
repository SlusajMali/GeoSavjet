import { describe, expect, it } from "vitest";
import { clampRoof, parseTariff, roofEnergy, roofSavingsEur } from "./roof";

describe("roof", () => {
  it("scales PVGIS per kWp to the system power", () => {
    const r = roofEnergy({ yearKwh: 1400, monthly: [50, 100, 150] }, 5);
    expect(r.yearKwh).toBe(7000);
    expect(r.monthly).toEqual([250, 500, 750]);
  });
  it("clamps input and replaces NaN with defaults", () => {
    expect(clampRoof({ kwp: 500, angle: 120, aspect: -300 })).toEqual({ kwp: 100, angle: 90, aspect: -180 });
    expect(clampRoof({ kwp: NaN, angle: NaN, aspect: NaN })).toEqual({ kwp: 5, angle: 30, aspect: 0 });
  });
  it("gives no euro figure without a valid tariff", () => {
    expect(roofSavingsEur(7000, NaN)).toBeNull();
    expect(roofSavingsEur(7000, 0)).toBeNull();
    expect(roofSavingsEur(7000, 0.1)).toBe(700);
  });
  it("accepts a decimal comma", () => {
    expect(parseTariff(" 0,12 ")).toBeCloseTo(0.12);
    expect(parseTariff("")).toBe(0);
    expect(parseTariff("abc")).toBeNaN();
  });
});
