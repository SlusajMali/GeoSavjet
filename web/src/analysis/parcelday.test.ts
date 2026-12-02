import { describe, expect, it } from "vitest";
import type { AgroDay, AgroForecast, EnsembleTmin, Hour, SeasonDay } from "../map/api";
import type { ParcelFeed } from "../map/parcel-feed";
import { parcelDay, workDay } from "./parcelday";

const add = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

function fc(today: string): AgroForecast {
  const days: AgroDay[] = [];
  const hours: Hour[] = [];
  for (let i = -7; i < 16; i++) {
    const date = add(today, i);
    days.push({ date, minC: 12, maxC: 20, rainMm: 0, et0Mm: 2, sunshineS: 0, radiationMJ: 0, past: i < 0 });
    for (let h = 0; h < 24; h++) hours.push({ time: `${date}T${String(h).padStart(2, "0")}:00`, tC: 12, rh: 50, rainMm: 0, vpdKpa: 1, soil0C: null, soil6C: null, soilM0_1: null, soilM1_3: null });
  }
  return { source: "Open-Meteo", elevationM: null, today, hours, days };
}
const ens = (today: string, members: number): EnsembleTmin => {
  const times = Array.from({ length: 16 * 24 }, (_, i) => `${add(today, Math.floor(i / 24))}T${String(i % 24).padStart(2, "0")}:00`);
  return { model: "ecmwf_ifs025", times, members: Array.from({ length: members }, () => times.map(() => 8)) };
};
const season = (today: string): SeasonDay[] =>
  Array.from({ length: 80 }, (_, i) => ({ date: add(`${today.slice(0, 4)}-03-01`, i), minC: 8, maxC: 18, rainMm: 1, et0Mm: 2 })).filter((d) => d.date < today);
const feed = (today = "2026-05-19"): ParcelFeed => ({ today, elevationM: 100, forecast: fc(today), ensemble: ens(today, 50), season: season(today) });

describe("parcelDay", () => {
  it("takes the first 7 non-past days and the ensemble member count", () => {
    const d = parcelDay(feed(), "vinova_loza", [])!;
    expect(d.days7.map((x) => x.date)).toEqual(Array.from({ length: 7 }, (_, i) => add("2026-05-19", i)));
    expect(d.ensembleMembers).toBe(50);
    expect(d.frostNights.every((n) => n.date <= add("2026-05-19", 6))).toBe(true);
  });
  it("is null without a forecast", () => {
    expect(parcelDay({ ...feed(), forecast: null }, "vinova_loza", [])).toBeNull();
  });
  it("degrades without ensemble and season", () => {
    const d = parcelDay({ ...feed(), ensemble: null, season: null }, "vinova_loza", [])!;
    expect(d).toMatchObject({ ensembleMembers: 0, frostNights: [], gdd: null });
    expect(d.irrigation.kind).toBe("unknown");
  });
  it("passes irrigations to the balance", () => {
    const base = parcelDay(feed(), "vinova_loza", [])!;
    const wet = parcelDay(feed(), "vinova_loza", [{ date: "2026-05-18", mm: 100 }])!;
    expect(wet.irrigation).not.toEqual(base.irrigation);
  });
});

describe("workDay", () => {
  const day = (minC: number, maxC: number, rainMm = 0): AgroDay => ({ date: "2026-12-02", minC, maxC, rainMm, et0Mm: 1, sunshineS: 0, radiationMJ: 5, past: false });
  it("-9 °C is no work day, nor a day below 5 °C or above 32 °C", () => {
    expect(workDay(day(-9, 3))).toBe("frost");
    expect(workDay(day(-0.5, 12))).toBe("frost");
    expect(workDay(day(1, 4.9))).toBe("cold");
    expect(workDay(day(20, 32.5))).toBe("hot");
    expect(workDay(day(0, 5))).toBe("good");
  });
  it("a dry warm day after rain yesterday is the soft-soil day; after a downpour or on a cool day it is not", () => {
    expect(workDay(day(8, 18), day(9, 15, 8))).toBe("soft");
    expect(workDay(day(8, 18), day(9, 15, 1))).toBe("good");
    expect(workDay(day(8, 18), day(9, 15, 30))).toBe("good");
    expect(workDay(day(3, 8), day(4, 9, 8))).toBe("good");
    expect(workDay(day(8, 18, 3), day(9, 15, 8))).toBe("rain");
    expect(workDay(undefined)).toBe("unknown");
  });
});
