import { describe, expect, it } from "vitest";
import {
  CROP_WATER,
  DOWNY_310,
  PARAM_SOURCES,
  POWDERY_UCD,
  ROOT_DEPTH_M,
  SCAB_MILLS,
  SOIL_TAW_M3M3,
} from "./agro-params";

describe("agro-params", () => {
  it("every rule has a non-empty source with a year", () => {
    const sources = [
      DOWNY_310.source,
      POWDERY_UCD.source,
      SCAB_MILLS.source,
      ...Object.values(CROP_WATER).map((c) => c.source),
      ...Object.values(PARAM_SOURCES).map((s) => s.source),
    ];
    for (const s of sources) expect(s).toMatch(/\d{4}/);
  });

  it("every verified source names a URL, a Table or a page", () => {
    const verified = [
      DOWNY_310.source,
      POWDERY_UCD.source,
      SCAB_MILLS.source,
      ...Object.values(CROP_WATER).map((c) => c.source),
      ...Object.values(PARAM_SOURCES).filter((s) => s.verified).map((s) => s.source),
    ];
    for (const s of verified) expect(s).toMatch(/https?:\/\/|Table \d|\bpp?\. \d/);
  });

  it("lists exactly the unverified plain constants, each marked as pending agronomist", () => {
    const unverified = Object.entries(PARAM_SOURCES).filter(([, s]) => !s.verified);
    expect(unverified.map(([k]) => k).sort()).toEqual(
      ["DISEASE_MONTHS", "DRY_AIR_VPD_KPA", "ENSEMBLE_FROST_C", "FROST_NIGHT_SHARE", "GDD_BASE_C", "GDD_VINE_TMAX_CAP_C", "IRRIGATION_SEASON", "PAR", "WET_BREAK_JOIN_H", "WET_RH"],
    );
    for (const [, s] of unverified) expect(s.source).toContain("privremeno, čeka potvrdu agronoma");
  });

  it("CROP_WATER covers exactly the 7 older crops", () => {
    expect(Object.keys(CROP_WATER).sort()).toEqual(
      ["breskva", "dunja", "jabuka", "kruska", "maslina", "sljiva", "vinova_loza"],
    );
  });

  it("RAW is p x 140 mm", () => {
    expect(CROP_WATER.vinova_loza.p * 1000 * SOIL_TAW_M3M3 * ROOT_DEPTH_M).toBeCloseTo(0.45 * 140, 6);
    expect(CROP_WATER.maslina.p * 1000 * SOIL_TAW_M3M3 * ROOT_DEPTH_M).toBeCloseTo(0.65 * 140, 6);
  });

  it("Mills table is sorted by temperature and every hour value is positive", () => {
    if (!SCAB_MILLS.enabled) {
      expect(SCAB_MILLS.table).toHaveLength(0);
      return;
    }
    const t = SCAB_MILLS.table.map((r) => r.tC);
    expect(t).toEqual([...t].sort((a, b) => a - b));
    for (const r of SCAB_MILLS.table) expect(r.light).toBeGreaterThan(0);
  });

  it("powdery bands cover 0 to 100 in steps of 10", () => {
    const { nisko, umjereno, visoko } = POWDERY_UCD.bands;
    expect(nisko[0]).toBe(0);
    expect(visoko[1]).toBe(100);
    for (const v of [...nisko, ...umjereno, ...visoko]) expect(v % 10).toBe(0);
    expect(nisko[1] + 10).toBe(umjereno[0]);
    expect(umjereno[1] + 10).toBe(visoko[0]);
  });
});
