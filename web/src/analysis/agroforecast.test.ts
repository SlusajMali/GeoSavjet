import { describe, expect, it } from "vitest";
import { dli, frostProbability, gdd, heatDays, soilSummary } from "./agroforecast";
import { parseAgroForecast, parseEnsemble, type AgroDay, type Hour, type SeasonDay } from "../map/api";
import forecast from "./__fixtures__/om-forecast.json";
import ensemble from "./__fixtures__/om-ensemble.json";

const OLD = "2000-01-01"; // a today before every night, so all nights count
const hr = (time: string, o: Partial<Hour> = {}): Hour => ({ time, tC: null, rh: null, rainMm: null, vpdKpa: null, soil0C: null, soil6C: null, soilM0_1: null, soilM1_3: null, ...o });
const times = (date: string, prev: string) => {
  const t: string[] = [];
  for (let h = 18; h < 24; h++) t.push(`${prev}T${String(h).padStart(2, "0")}:00`);
  for (let h = 0; h <= 12; h++) t.push(`${date}T${String(h).padStart(2, "0")}:00`);
  return t;
};
const ens = (t: string[], vals: (number | null)[]) => ({ model: "ecmwf_ifs025" as const, times: t, members: vals.map((v) => t.map((x) => (x.endsWith("T03:00") ? v : 10))) });

describe("frostProbability", () => {
  const t = times("2027-04-20", "2027-04-19");
  it("counts members at or below 2 C", () => {
    const vals = [...Array(26).fill(2.0), ...Array(25).fill(2.1)];
    const [n] = frostProbability(ens(t, vals), [], "vinova_loza", OLD);
    expect(n).toMatchObject({ date: "2027-04-20", members: 51, below: 26, sensitive: true, soilFrost: false });
    expect(n.share).toBeCloseTo(26 / 51);
  });
  it("window ends at 08:00 inclusive", () => {
    const e = ens(t, [10]);
    e.members[0][t.indexOf("2027-04-20T08:00")] = 2;
    expect(frostProbability(e, [], "jabuka", OLD)[0].below).toBe(1);
    const e2 = ens(t, [10]);
    e2.members[0][t.indexOf("2027-04-20T09:00")] = 2;
    expect(frostProbability(e2, [], "jabuka", OLD)[0].below).toBe(0);
  });
  it("50 members, null members dropped, all-null night omitted", () => {
    expect(frostProbability(ens(t, Array(50).fill(5)), [], "jabuka", OLD)[0].members).toBe(50);
    const mixed = ens(t, [1, 1]);
    mixed.members[0] = t.map(() => null as unknown as number);
    expect(frostProbability(mixed, [], "jabuka", OLD)[0].members).toBe(1);
    const allNull = { model: "ecmwf_ifs025" as const, times: t, members: [t.map(() => null)] };
    expect(frostProbability(allNull, [], "jabuka", OLD)).toEqual([]);
  });
  it("today filters to future nights", () => {
    expect(frostProbability(ens(t, [1]), [], "jabuka", "2027-04-20")).toEqual([]);
    expect(frostProbability(ens(t, [1]), [], "jabuka", "2027-04-19")).toHaveLength(1);
  });
  it("soil frost from hours", () => {
    const [n] = frostProbability(ens(t, [5]), [hr("2027-04-20T04:00", { soil0C: -0.5 })], "jabuka", OLD);
    expect(n.soilFrost).toBe(true);
  });
  it("DST day 2027-03-28", () => {
    const t2 = times("2027-03-28", "2027-03-27").filter((x) => x !== "2027-03-28T02:00");
    expect(frostProbability(ens(t2, [1]), [], "jabuka", OLD).filter((n) => n.date === "2027-03-28")).toHaveLength(1);
  });
  it("fixture smoke", () => {
    const e = parseEnsemble(ensemble)!;
    const nights = frostProbability(e, parseAgroForecast(forecast, "2026-11-22")!.hours, "vinova_loza", OLD);
    expect(nights.length).toBeGreaterThan(0);
    for (const n of nights) expect(Number.isNaN(n.share)).toBe(false);
  });
});

describe("gdd", () => {
  const day = (date: string, minC: number, maxC: number, past = false): AgroDay => ({ date, minC, maxC, rainMm: 0, et0Mm: null, sunshineS: null, radiationMJ: null, past });
  const arch = (date: string, minC: number, maxC: number): SeasonDay => ({ date, minC, maxC, rainMm: 0, et0Mm: null });
  it("vine cap, floor, apple base, unknown crop", () => {
    expect(gdd([arch("2026-06-01", 20, 34)], [], "vinova_loza", "2026-06-02")!.season).toBe(15);
    expect(gdd([arch("2026-06-01", 2, 6)], [], "vinova_loza", "2026-06-02")!.season).toBe(0);
    expect(gdd([arch("2026-06-01", 10, 20)], [], "jabuka", "2026-06-02")!.season).toBe(10.5);
    expect(gdd([], [], "orah", "2026-06-02")).toBeNull();
  });
  it("season split and next16", () => {
    const g = gdd([arch("2026-06-01", 10, 30)], [day("2026-06-01", 10, 30, true), day("2026-06-02", 10, 30, true), day("2026-06-03", 10, 30), day("2026-06-04", 10, 30)], "jabuka", "2026-06-03")!;
    // archive 06-01 + forecast 06-02 before today; today 06-03 and 06-04 ahead
    expect(g).toMatchObject({ base: 4.5, inSeason: true, seasonYear: 2026, season: 31, next16: 31 });
  });
  it("trailing null archive days are filled from the forecast", () => {
    const nullDay: SeasonDay = { date: "2026-06-02", minC: null, maxC: null, rainMm: null, et0Mm: null };
    const g = gdd([arch("2026-06-01", 10, 30), nullDay], [day("2026-06-02", 10, 30, true)], "jabuka", "2026-06-03")!;
    expect(g.season).toBe(31);
  });
  it("season boundaries", () => {
    expect(gdd([arch("2026-06-01", 10, 30)], [], "jabuka", "2026-11-01")).toMatchObject({ inSeason: false, seasonYear: 2026, next16: 0, season: 15.5 });
    expect(gdd([arch("2026-03-31", 10, 30)], [], "jabuka", "2026-04-01")).toMatchObject({ inSeason: true, season: 0 });
    expect(gdd([], [], "jabuka", "2026-04-01")).toBeNull(); // archive missing in season is unknown, never 0
    expect(gdd([], [], "jabuka", "2027-02-01")).toMatchObject({ inSeason: false, seasonYear: 2026 });
  });
});

describe("heat, light, soil", () => {
  const d = (date: string, maxC: number): AgroDay => ({ date, minC: 20, maxC, rainMm: 0, et0Mm: null, sunshineS: null, radiationMJ: null, past: false });
  it("heatDays threshold and dry air", () => {
    const r = heatDays([d("2026-07-01", 35), d("2026-07-02", 34.9)], [hr("2026-07-01T15:00", { vpdKpa: 3 })]);
    expect(r).toEqual([{ date: "2026-07-01", maxC: 35, dryAir: true }]);
    expect(heatDays([{ ...d("2026-06-30", 38), past: true }], [])).toEqual([]);
  });
  it("dli", () => expect(dli(5.79)).toBe(12.7));
  it("soilSummary skips nulls", () => {
    const r = soilSummary([hr("2026-07-01T00:00"), hr("2026-07-02T00:00", { soil0C: 10 }), hr("2026-07-02T01:00", { soil0C: 12, soilM0_1: 0.3 })]);
    expect(r).toEqual([{ date: "2026-07-02", t0C: 11, t6C: null, moisture: 0.3 }]);
  });
});
