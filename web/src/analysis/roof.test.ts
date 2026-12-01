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

import {
  PANEL_KWP,
  PANEL_M2,
  kwpFromPanels,
  m2FromPanels,
  panelsFromKwp,
  panelsFromM2,
  roofLimit,
  roofValueEur,
} from "./roof";

describe("roof panels", () => {
  it("converts m2, kWp and panels with whole panels only", () => {
    expect(PANEL_M2).toBe(2);
    expect(PANEL_KWP).toBe(0.43);
    expect(panelsFromM2(25)).toBe(12);
    expect(panelsFromM2(1.9)).toBe(0);
    expect(panelsFromM2(NaN)).toBe(0);
    expect(panelsFromKwp(5)).toBe(11);
    expect(panelsFromKwp(0.43)).toBe(1);
    expect(kwpFromPanels(10)).toBeCloseTo(4.3);
    expect(m2FromPanels(10)).toBe(20);
  });
});

describe("roofLimit", () => {
  it("is ok inside every limit", () => {
    const r = roofLimit({ kwp: 5, connectionKw: 11, roofM2: 40 });
    expect(r.status).toBe("ok");
    expect(r.overRoof).toBe(false);
    expect(r.maxKwp).toBe(11);
  });
  it("flags over-connection (Art. 62)", () => {
    const r = roofLimit({ kwp: 12, connectionKw: 10 });
    expect(r.status).toBe("over-connection");
    expect(r.maxKwp).toBe(10);
  });
  it("flags over-16 and over-50 (Art. 66)", () => {
    expect(roofLimit({ kwp: 20 }).status).toBe("over-16");
    expect(roofLimit({ kwp: 20 }).maxKwp).toBe(16);
    expect(roofLimit({ kwp: 60, connectionKw: 100 }).status).toBe("over-50");
  });
  it("marks the roof separately and the m2 cap follows the smaller limit", () => {
    const r = roofLimit({ kwp: 5, roofM2: 10 });
    expect(r.status).toBe("over-roof");
    expect(r.overRoof).toBe(true);
    expect(r.maxM2).toBe(10);
    expect(roofLimit({ kwp: 1, connectionKw: 2 }).maxM2).toBe(panelsFromKwp(2) * PANEL_M2);
  });
  it("keeps a legal breach calculable only with the override flag", () => {
    expect(roofLimit({ kwp: 20 }).blocked).toBe(true);
    const o = roofLimit({ kwp: 20, override: true });
    expect(o.blocked).toBe(false);
    expect(o.overridden).toBe(true);
    expect(roofLimit({ kwp: 5, roofM2: 10 }).blocked).toBe(false);
  });
});

describe("roofValueEur", () => {
  it("is null without a tariff", () => {
    expect(roofValueEur({ yearKwh: 5000, tariffEurPerKwh: NaN })).toBeNull();
  });
  it("caps by yearly consumption (net metering carries kWh over)", () => {
    expect(roofValueEur({ yearKwh: 5000, tariffEurPerKwh: 0.1 })).toBe(500);
    expect(roofValueEur({ yearKwh: 5000, tariffEurPerKwh: 0.1, yearConsumptionKwh: 3000 })).toBe(300);
    expect(roofValueEur({ yearKwh: 2000, tariffEurPerKwh: 0.1, yearConsumptionKwh: 3000 })).toBe(200);
  });
});
