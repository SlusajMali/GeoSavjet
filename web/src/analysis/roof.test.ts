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
  it("is ok inside every limit and snaps kWp to whole panels", () => {
    const r = roofLimit({ kwp: 5.5, connectionKw: 11, roofM2: 24 });
    expect(r.status).toBe("ok");
    expect(r.kind).toBeNull();
    expect(r.panels).toBe(12);
    expect(r.kwp).toBe(5.16);
    expect(r.needsConfirm).toBe(false);
    expect(roofLimit({ kwp: 5.16, roofM2: 24 }).status).toBe("ok");
  });
  it("{20 kWp, connection 30}: billing, not law", () => {
    const r = roofLimit({ kwp: 20, connectionKw: 30 });
    expect(r.panels).toBe(46);
    expect(r.kwp).toBe(19.78);
    expect(r.status).toBe("over-16");
    expect(r.kind).toBe("billing");
    expect(r.needsConfirm).toBe(true);
    expect(r.maxLegalKwp).toBe(29.67);
    expect(r.maxNetMeteringKwp).toBe(15.91);
    expect(r.maxNetMeteringM2).toBe(74);
    expect(r.maxRoofKwp).toBeNull();
    expect(r.recommendedKwp).toBe(15.91);
  });
  it("{60 kWp, connection 55}: connection (Art. 62) wins over over-50", () => {
    const r = roofLimit({ kwp: 60, connectionKw: 55 });
    expect(r.status).toBe("over-connection");
    expect(r.kind).toBe("law");
    expect(r.maxLegalKwp).toBe(54.61);
    expect(r.needsConfirm).toBe(true);
    expect(roofLimit({ kwp: 60, connectionKw: 100 }).status).toBe("over-50");
    expect(roofLimit({ kwp: 60, connectionKw: 100 }).kind).toBe("billing");
  });
  it("{5 kWp, roof 10 m2}: physical, roof maximum in whole panels", () => {
    const r = roofLimit({ kwp: 5, roofM2: 10 });
    expect(r.panels).toBe(11);
    expect(r.status).toBe("over-roof");
    expect(r.kind).toBe("physical");
    expect(r.overRoof).toBe(true);
    expect(r.maxRoofKwp).toBe(2.15);
    expect(r.maxRoofM2).toBe(10);
    expect(r.recommendedKwp).toBe(2.15);
    expect(r.recommendedM2).toBe(10);
    expect(r.needsConfirm).toBe(false);
    expect(roofLimit({ kwp: 5, roofM2: 9 }).maxRoofM2).toBe(8);
  });
  it("override clears needsConfirm for law and billing", () => {
    const o = roofLimit({ kwp: 20, override: true });
    expect(o.needsConfirm).toBe(false);
    expect(o.overridden).toBe(true);
    expect(o.kind).toBe("billing");
  });
  it("rejects invalid input but allows an omitted connection", () => {
    for (const x of [NaN, 0, -3, 0.2]) expect(roofLimit({ kwp: x }).status).toBe("invalid");
    expect(roofLimit({ kwp: 5, connectionKw: 0 }).status).toBe("invalid");
    expect(roofLimit({ kwp: 5, connectionKw: NaN }).status).toBe("invalid");
    expect(roofLimit({ kwp: 5, roofM2: 0 }).status).toBe("invalid");
    expect(roofLimit({ kwp: 5 }).status).toBe("ok");
  });
});

describe("roofValueEur", () => {
  it("is null eur without a tariff", () => {
    expect(roofValueEur({ yearKwh: 5000, kwp: 5, tariffEurPerKwh: NaN })).toMatchObject({ eur: null, reason: "no-tariff" });
  });
  it("up to 16 kW caps by consumption and returns the surplus unpriced", () => {
    expect(roofValueEur({ yearKwh: 5000, kwp: 5, tariffEurPerKwh: 0.1 })).toEqual({ eur: 500, surplusKwh: 0, reason: null });
    expect(roofValueEur({ yearKwh: 5000, kwp: 5, tariffEurPerKwh: 0.1, yearConsumptionKwh: 3000 })).toEqual({
      eur: 300,
      surplusKwh: 2000,
      reason: null,
    });
    expect(roofValueEur({ yearKwh: 2000, kwp: 16, tariffEurPerKwh: 0.1, yearConsumptionKwh: 3000 })).toEqual({
      eur: 200,
      surplusKwh: 0,
      reason: null,
    });
  });
  it("above 16 kW gives no euro: net billing, self-use share unknown", () => {
    expect(roofValueEur({ yearKwh: 28000, kwp: 20, tariffEurPerKwh: 0.1, yearConsumptionKwh: 25000 })).toEqual({
      eur: null,
      surplusKwh: null,
      reason: "net-billing",
    });
  });
});
