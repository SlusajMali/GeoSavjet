import { describe, expect, it } from "vitest";
import { buildWarnings } from "./warnings";
import { SCAB_MILLS } from "./agro-params";
import type { AgroDay, AgroForecast, Hour } from "../map/api";

const add = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

/** 7 past days + 16 forecast days from `today`; per-date overrides for min, max and hourly rain. */
function fc(today: string, o: { min?: Record<string, number>; max?: Record<string, number>; rain?: Record<string, number> } = {}): AgroForecast {
  const days: AgroDay[] = [];
  const hours: Hour[] = [];
  for (let i = -7; i < 16; i++) {
    const date = add(today, i);
    days.push({ date, minC: o.min?.[date] ?? 5, maxC: o.max?.[date] ?? 20, rainMm: 0, et0Mm: 2, sunshineS: 0, radiationMJ: 0, past: i < 0 });
    for (let h = 0; h < 24; h++) {
      hours.push({ time: `${date}T${String(h).padStart(2, "0")}:00`, tC: 12, rh: 50, rainMm: o.rain?.[date] ?? 0, vpdKpa: 1, soil0C: null, soil6C: null, soilM0_1: null, soilM1_3: null });
    }
  }
  return { source: "Open-Meteo", elevationM: null, today, hours, days };
}

describe("buildWarnings", () => {
  it("merges frost, heat and 3-10 in level order", () => {
    const f = fc("2027-04-10", { min: { "2027-04-12": -3 }, max: { "2027-04-14": 36 }, rain: { "2027-04-11": 0.5 } });
    const { warnings } = buildWarnings("vinova_loza", f);
    expect(warnings.map((w) => w.kind)).toEqual(["frost", "heat", "plamenjaca"]);
    expect(warnings.map((w) => w.level)).toEqual(["visoko", "visoko", "umjereno"]);
    expect(warnings[0].extremeC).toBe(-3);
    expect(warnings[2].forecast).toBe(true);
  });

  it("frost outside sensitive months is umjereno and sorts by date", () => {
    const f = fc("2027-06-10", { min: { "2027-06-12": -3 }, rain: { "2027-06-11": 0.5 } });
    const { warnings } = buildWarnings("vinova_loza", f);
    expect(warnings.map((w) => [w.kind, w.level])).toEqual([["plamenjaca", "umjereno"], ["frost", "umjereno"]]);
  });

  it("frost on forecast day 9 and in the past is not listed", () => {
    const f = fc("2027-04-10", { min: { "2027-04-19": -3, "2027-04-08": -3 } });
    expect(buildWarnings("vinova_loza", f).warnings).toEqual([]);
  });

  it("orah has noRules and no disease kinds; vine has noRules false", () => {
    const f = fc("2027-04-10", { rain: { "2027-04-11": 0.5 } });
    const o = buildWarnings("orah", f);
    expect(o.noRules).toBe(true);
    expect(o.warnings).toEqual([]);
    expect(buildWarnings("vinova_loza", fc("2027-04-10")).noRules).toBe(false);
  });

  it("maslina with an empty list has rules", () => {
    expect(buildWarnings("maslina", fc("2027-04-10")).noRules).toBe(false);
  });

  it("orah still gets frost and keeps noRules", () => {
    const o = buildWarnings("orah", fc("2027-04-10", { min: { "2027-04-12": -3 } }));
    expect(o.noRules).toBe(true);
    expect(o.warnings[0].kind).toBe("frost");
  });

  it("jabuka with Mills disabled lists krastavost as disabled", () => {
    const was = SCAB_MILLS.enabled;
    SCAB_MILLS.enabled = false;
    try {
      const s = buildWarnings("jabuka", fc("2027-04-10"));
      expect(s.disabled).toContain("krastavost");
    } finally {
      SCAB_MILLS.enabled = was;
    }
  });

  it("jabuka infection becomes a nisko krastavost warning", () => {
    const f = fc("2027-04-10");
    f.hours.forEach((h) => {
      if (h.time >= "2027-04-12T00:00" && h.time < "2027-04-13T00:00") h.rainMm = 0.2;
    });
    const k = buildWarnings("jabuka", f).warnings.filter((w) => w.kind === "krastavost");
    expect(k).toHaveLength(1);
    expect(k[0].level).toBe("nisko");
    expect(k[0].wetHours).toBe(24);
    expect(k[0].meanC).toBeCloseTo(12);
  });

  it("pepelnica reports today's index, not the forecast end, and maps it to a band", () => {
    const f = fc("2027-07-10");
    // 12 h run in 21.1-29.4 on every day up to today, cool forecast after it
    f.hours.forEach((h) => (h.tC = h.time.slice(0, 10) <= "2027-07-10" && h.time.slice(11, 13) >= "12" ? 25 : 15));
    const p = buildWarnings("vinova_loza", f).warnings.find((w) => w.kind === "pepelnica");
    expect(p?.dates).toEqual(["2027-07-10"]);
    expect(p?.index).toBe(100);
    expect(p?.level).toBe("visoko");
  });

  it("no pepelnica when today is outside its months", () => {
    const f = fc("2027-10-03");
    f.hours.forEach((h) => (h.tC = h.time.slice(11, 13) >= "12" ? 25 : 15));
    expect(buildWarnings("vinova_loza", f).warnings.some((w) => w.kind === "pepelnica")).toBe(false);
  });

  it("plamenjaca splits past and forecast dates", () => {
    const f = fc("2027-05-10", { rain: { "2027-05-08": 0.5, "2027-05-13": 0.5 } });
    const p = buildWarnings("vinova_loza", f).warnings.filter((w) => w.kind === "plamenjaca");
    expect(p.map((w) => [w.dates, w.forecast])).toEqual([[["2027-05-08", "2027-05-09"], false], [["2027-05-13", "2027-05-14"], true]]); // a 24 h window ending next day still holds the rain
  });

  it("scab infections group into one warning per past and forecast", () => {
    const f = fc("2027-04-10");
    f.hours.forEach((h) => {
      const d = h.time.slice(0, 10);
      if (d === "2027-04-12" || d === "2027-04-14") h.rainMm = 0.2;
    });
    const k = buildWarnings("jabuka", f).warnings.filter((w) => w.kind === "krastavost");
    expect(k).toHaveLength(1);
    expect(k[0]).toMatchObject({ dates: ["2027-04-12", "2027-04-14"], forecast: true, wetHours: 24 });
  });

  it("diseaseRules only where a disease rule ran", () => {
    for (const c of ["vinova_loza", "jabuka"]) expect(buildWarnings(c, fc("2027-05-10")).diseaseRules).toBe(true);
    for (const c of ["maslina", "kruska", "sljiva", "dunja", "breskva", "orah"]) {
      const s = buildWarnings(c, fc("2027-05-10"));
      expect(s.diseaseRules).toBe(false);
      expect(s.noRules).toBe(c === "orah");
    }
    const was = SCAB_MILLS.enabled;
    SCAB_MILLS.enabled = false;
    try {
      expect(buildWarnings("jabuka", fc("2027-05-10")).diseaseRules).toBe(false);
    } finally {
      SCAB_MILLS.enabled = was;
    }
  });
});
