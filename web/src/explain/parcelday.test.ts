import { describe, expect, it } from "vitest";
import { downyPrimary310 } from "../analysis/disease";
import { parcelDay, type ParcelDay } from "../analysis/parcelday";
import type { AgroDay, AgroForecast, EnsembleTmin, Hour, SeasonDay } from "../map/api";
import type { ParcelFeed } from "../map/parcel-feed";
import { dayMore, dayVerdict, irrigationDefaultMm, itemNote, todayItems, weekColumns, weekLines, weekMore, weekVerdict } from "./parcelday";
import { parcelReport } from "./report";
import { IRRIGATION_LIMITS } from "./warnings";

const add = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

/** 7 past days + 16 forecast days; daily max, min and rain by offset from today, hourly rain by ISO time. */
function fc(today: string, o: { max?: number[]; min?: number[]; rain?: number[]; hourRain?: Record<string, number> } = {}): AgroForecast {
  const days: AgroDay[] = [];
  const hours: Hour[] = [];
  for (let i = -7; i < 16; i++) {
    const date = add(today, i);
    days.push({ date, minC: o.min?.[i] ?? 12, maxC: o.max?.[i] ?? 20, rainMm: o.rain?.[i] ?? 0, et0Mm: 2, sunshineS: 36000, radiationMJ: 20, past: i < 0 });
    for (let h = 0; h < 24; h++) {
      const time = `${date}T${String(h).padStart(2, "0")}:00`;
      hours.push({ time, tC: 12, rh: 50, rainMm: o.hourRain?.[time] ?? 0, vpdKpa: 1, soil0C: 10, soil6C: 9, soilM0_1: 0.3, soilM1_3: null });
    }
  }
  return { source: "Open-Meteo", elevationM: null, today, hours, days };
}
const ens = (today: string, members: number): EnsembleTmin => {
  const times = Array.from({ length: 16 * 24 }, (_, i) => `${add(today, Math.floor(i / 24))}T${String(i % 24).padStart(2, "0")}:00`);
  return { model: "ecmwf_ifs025", times, members: Array.from({ length: members }, () => times.map(() => 8)) };
};
const season = (today: string): SeasonDay[] =>
  Array.from({ length: 80 }, (_, i) => ({ date: add(`${today.slice(0, 4)}-03-01`, i), minC: 8, maxC: 18, rainMm: 1, et0Mm: 2 })).filter((d) => d.date < today);

const TODAY = "2026-05-19"; // utorak
const sampleForecast = fc(TODAY, {
  max: [26, 22, 19, 21, 24, 27, 28],
  min: [14, 15, 13, 11, 12, 14, 16],
  rain: [0, 14, 6, 0, 0, 0, 1],
  hourRain: { "2026-05-20T00:00": 14, "2026-05-21T12:00": 6 },
});
const feed: ParcelFeed = { today: TODAY, elevationM: 100, forecast: sampleForecast, ensemble: ens(TODAY, 50), season: season(TODAY) };
const novemberFeed: ParcelFeed = { today: "2026-11-10", elevationM: 100, forecast: fc("2026-11-10"), ensemble: null, season: [] };
// the stated irrigation status keeps the text tests independent of the balance maths
const sample: ParcelDay = {
  ...parcelDay(feed, "vinova_loza", [])!,
  irrigation: { kind: "soon", inDays: 3, amountMm: 25, soilWaterShare: 0.71, skippedDays: 0 },
};

describe("Danas and week text", () => {
  it("sample fires the 3-10 rule on 2026-05-20 only", () => {
    expect(downyPrimary310(sampleForecast.hours)).toEqual(["2026-05-20"]);
    expect(sample.warnings.warnings.map((w) => [w.kind, w.dates])).toEqual([["plamenjaca", ["2026-05-20"]]]);
  });
  it("dayVerdict on the sample day", () => {
    expect(dayVerdict(sample)).toBe("Suh dan, od 14 do 26 °C, dobar za radove na parceli. Sutra kiša može otvoriti prvu zarazu plamenjačom, a zaliti treba do petka.");
  });
  it("todayItems on the sample day", () => {
    expect(todayItems(sample).map((i) => [i.tag, i.tone, i.title])).toEqual([
      ["UMJERENO", "melon", "Plamenjača, sutra"],
      ["ZA 3 DANA", "blue", "Navodnjavanje"],
      ["NEMA", "plain", "Bez mraza i vrućine"],
    ]);
    expect(todayItems(sample)[0].body).toBe("Oko 14 mm kiše pri više od 10 °C. To je rizik po pravilu 3-10, ne nalaz bolesti.");
    expect(todayItems(sample)[1].body).toBe("Zalijte u naredna 3 dana, oko 25 mm, to jest 25 litara po kvadratnom metru.");
    for (const i of todayItems(sample)) expect(i).not.toHaveProperty("source");
  });
  it("weekVerdict and weekLines on the sample day", () => {
    expect(weekVerdict(sample)).toBe("Topla sedmica sa 2 kišna dana. Srijeda nosi glavni rizik.");
    expect(weekLines(sample)[0]).toEqual({ tag: "UMJERENO", tone: "melon", text: "Plamenjača, srijeda: oko 14 mm kiše, uslovi za prvu zarazu." });
    expect(weekLines(sample)).toContainEqual({ tag: "ZA 3 DANA", tone: "blue", text: "Navodnjavanje do petka: oko 25 mm." });
    expect(weekLines(sample).at(-1)).toEqual({ tag: "NEMA", tone: "plain", text: "Mraz (vazduh na 2 m) i vrućina iznad 35 °C." });
  });
  it("weekColumns: labels, bar share and highlight", () => {
    const c = weekColumns(sample);
    expect(c.map((x) => x.label)).toEqual(["Danas", "Sri 20.", "Čet 21.", "Pet 22.", "Sub 23.", "Ned 24.", "Pon 25."]);
    expect(c[1]).toMatchObject({ rainShare: 0.7, highlight: true });
    expect(c[0]).toMatchObject({ rainShare: 0, capped: false, highlight: false });
    expect(c[1].capped).toBe(false);
    const wet = weekColumns({ ...sample, days7: sample.days7.map((x, i) => (i === 2 ? { ...x, rainMm: 99 } : i === 3 ? { ...x, rainMm: 20 } : x)) });
    expect(wet[2]).toMatchObject({ rainShare: 1, capped: true });
    expect(wet[3]).toMatchObject({ rainShare: 1, capped: true });
    expect(c[1].aria).toBe("srijeda 20. 5.: najviše 22 °C, najniže 15 °C, kiša 14 mm");
  });
  it("parcelDay with forecast only: irrigation unknown", () => {
    const d = parcelDay({ ...feed, ensemble: null, season: null }, "vinova_loza", [])!;
    expect(d.irrigation.kind).toBe("unknown");
  });
  it("newer crop in May: no-rules item first, irrigation uskoro", () => {
    expect(todayItems(parcelDay(feed, "tresnja", [])!).map((i) => i.tag)).toEqual(["NEMA PRAVILA", "USKORO", "NEMA"]);
  });
  it("vine in November: no irrigation item, calm verdict", () => {
    const d = parcelDay(novemberFeed, "vinova_loza", [])!;
    expect(todayItems(d).some((i) => i.title === "Navodnjavanje")).toBe(false);
    expect(dayVerdict(d)).toMatch(/Za narednih 7 dana nema upozorenja ni potrebe za zalivanjem\.$/);
  });
  it("hot, rainy and frost days", () => {
    const hot = parcelDay({ ...feed, forecast: fc(TODAY, { max: [37], min: [20] }) }, "maslina", [])!;
    expect(dayVerdict(hot)).toMatch(/^Vruć dan, do 37 °C\./);
    const wet = parcelDay({ ...feed, forecast: fc(TODAY, { rain: [5.4] }) }, "maslina", [])!;
    expect(dayVerdict(wet)).toMatch(/^Kišovit dan, oko 5 mm kiše, do 20 °C\./);
    const frost = parcelDay({ ...feed, forecast: fc(TODAY, { min: [12, 12, -3, -2] }) }, "maslina", [])!;
    expect(weekLines(frost)[0].text).toBe("Mraz, četvrtak i još 1 dan: do −3 °C (vazduh na 2 m).");
    expect(weekLines(frost).some((l) => l.tag === "NEMA")).toBe(false);
  });
  it("a -9 °C day and a cold day are never good for work, on the site and in the report", () => {
    const d = parcelDay({ ...novemberFeed, forecast: fc("2026-12-09", { min: [-9], max: [1] }) }, "jabuka", [])!;
    expect(dayVerdict(d)).toMatch(/^Dan sa mrazom, od −9 do 1 °C, radove na parceli ostavite za topliji dan\./);
    expect(dayVerdict(d)).not.toMatch(/dobar/);
    expect(parcelReport({ parcel: { cropId: "jabuka", cropLabel: "Jabuka", municipality: "Bar" }, day: d, diary: [] }).sections[0].lines[0]).toBe("Danas je mraz, radove na parceli ostavite za topliji dan.");
    const cold = parcelDay({ ...novemberFeed, forecast: fc("2026-12-09", { min: [1], max: [4] }) }, "jabuka", [])!;
    expect(dayVerdict(cold)).toMatch(/^Hladan dan, od 1 do 4 °C, radove na parceli ostavite za topliji dan\./);
  });
  it("a dry warm day after rain yesterday says the soil is soft and good to work", () => {
    const d = parcelDay({ ...feed, forecast: fc(TODAY, { rain: Object.assign([], { "-1": 8 }) }) }, "maslina", [])!;
    expect(dayVerdict(d)).toMatch(/^Suh i topao dan poslije jučerašnje kiše, od 12 do 20 °C, zemlja je meka i dobra za obradu\./);
    expect(parcelReport({ parcel: { cropId: "maslina", cropLabel: "Maslina", municipality: "Bar" }, day: d, diary: [] }).sections[0].lines[0]).toBe("Poslije jučerašnje kiše zemlja je meka, danas je dobar dan za obradu.");
  });
  it("olive in December: -4 °C is tolerated and said so, -9 °C is a warning", () => {
    const mild = parcelDay({ ...novemberFeed, forecast: fc("2026-12-09", { min: [3, -4], max: [10, 6] }) }, "maslina", [])!;
    expect(mild.warnings.warnings).toEqual([]);
    const item = todayItems(mild).find((i) => i.kind === "frostheat")!;
    expect([item.tag, item.title, item.body]).toEqual(["NISKO", "Mraz", "Mraz do −4 °C (vazduh na 2 m). Za maslinu je to podnošljivo, zimi strada tek od −7 °C."]);
    expect(weekLines(mild).some((l) => l.tag === "NEMA")).toBe(false);
    const hard = parcelDay({ ...novemberFeed, forecast: fc("2026-12-09", { min: [3, -9], max: [10, 2] }) }, "maslina", [])!;
    expect(hard.warnings.warnings.map((w) => [w.kind, w.level, w.extremeC])).toEqual([["frost", "visoko", -9]]);
    expect(dayVerdict(hard)).toMatch(/Sutra se očekuje mraz \(vazduh na 2 m\)/);
  });
  it("ensemble-only frost night shows NISKO", () => {
    const e = ens(TODAY, 10);
    e.members[0] = e.members[0].map((v, i) => (e.times[i].startsWith("2026-05-21") ? -2 : v));
    const d = parcelDay({ ...feed, ensemble: e }, "maslina", [])!;
    const item = todayItems(d).find((i) => i.title === "Mraz")!;
    expect([item.tag, item.tone]).toEqual(["NISKO", "plain"]);
    expect(item.body).toMatch(/^Četvrtak 21.5. hladna noć blizu nule \(do \+2 °C na 2 m\), mraz pri tlu je moguć, oko 10 % varijanti\.$/);
  });
  it("ensemble frost night level follows the share: 0.1 NISKO, 0.3 UMJERENO, 0.5 VISOKO, named in the verdict from umjereno", () => {
    const night = (k: number) => {
      const e = ens(TODAY, 10);
      for (let m = 0; m < k; m++) e.members[m] = e.members[m].map((v, i) => (e.times[i].startsWith("2026-05-21") ? -2 : v));
      return parcelDay({ ...feed, ensemble: e }, "maslina", [])!;
    };
    const tagOf = (d: ParcelDay) => todayItems(d).find((i) => i.kind === "frostheat")!;
    expect([tagOf(night(1)).tag, tagOf(night(1)).tone]).toEqual(["NISKO", "plain"]);
    expect([tagOf(night(3)).tag, tagOf(night(3)).tone]).toEqual(["UMJERENO", "melon"]);
    expect([tagOf(night(5)).tag, tagOf(night(5)).tone]).toEqual(["VISOKO", "melon"]);
    expect(weekLines(night(5)).find((l) => /mraz pri tlu je moguć, oko 50/.test(l.text))?.tag).toBe("VISOKO");
    expect(dayVerdict(night(1))).not.toMatch(/mraz/);
    expect(dayVerdict(night(3))).toMatch(/Četvrtak ima hladnu noć blizu nule \(do \+2 °C na 2 m\), mraz pri tlu je moguć, oko 30 % varijanti prognoze/);
    expect(dayVerdict(night(5))).toMatch(/dobar za radove na parceli\. Četvrtak ima hladnu noć blizu nule \(do \+2 °C na 2 m\), mraz pri tlu je moguć, oko 50 % varijanti prognoze/);
  });
  it("every item carries a kind; the irrigation item is found by kind", () => {
    expect(todayItems(sample).map((i) => i.kind)).toEqual(["plamenjaca", "irrigation", "frostheat"]);
    expect(todayItems(parcelDay(feed, "tresnja", [])!).map((i) => i.kind)).toEqual(["norules", "irrigation", "frostheat"]);
  });
  it("the advisor note shows under disease items only", () => {
    const items = todayItems(sample);
    expect(items.filter((i) => itemNote(i)).map((i) => i.kind)).toEqual(["plamenjaca"]);
    expect(itemNote(items[0])).toMatch(/savjetodavcem ili agronomom/);
    expect(todayItems(parcelDay(feed, "tresnja", [])!).some((i) => itemNote(i))).toBe(false);
  });
  it("dayMore carries the limits, advisor note and the new limits wording", () => {
    const lines = dayMore(sample);
    expect(lines).toContain(IRRIGATION_LIMITS);
    expect(IRRIGATION_LIMITS).toContain("ni zalivanja koja niste upisali dugmetom Zalio sam");
    expect(lines.join(" ")).toContain("savjetodavcem");
  });
  it("weekMore: rows without wind, extra lines", () => {
    const m = weekMore(sample, sampleForecast.days);
    expect(m.rows).toHaveLength(16);
    expect(m.rows[0]).toMatchObject({ label: "Danas", maxC: "26", minC: "14", rainMm: "0", et0Mm: "2" });
    expect(m.lines.some((l) => l.startsWith("Isparavanje"))).toBe(true);
    expect(m.lines.some((l) => l.startsWith("Tlo:"))).toBe(true);
  });
  it("no string carries an em dash or treatment words", () => {
    for (const s of [dayVerdict(sample), weekVerdict(sample), ...todayItems(sample).flatMap((i) => [i.title, i.body]), ...weekLines(sample).map((l) => l.text), ...dayMore(sample)])
      expect(s).not.toMatch(/\u2014|fungicid|doza|ml\b|kg\/ha|\bAI\b/);
  });
  it("calm verdict claims water only when the balance ran and the crop has rules", () => {
    const calm = { ...sample, warnings: { ...sample.warnings, warnings: [] } };
    expect(dayVerdict({ ...calm, irrigation: { kind: "none", skippedDays: 0, soilWaterShare: 0.9 } })).toMatch(/nema upozorenja ni potrebe za zalivanjem\.$/);
    expect(dayVerdict({ ...calm, irrigation: { kind: "unknown", skippedDays: 9 } })).toMatch(/nema upozorenja po našim pravilima\.$/);
    expect(dayVerdict(parcelDay(feed, "tresnja", [])!)).toMatch(/nema upozorenja po našim pravilima\.$/);
  });
  it("umjereno pepelnica is an event, nisko is not", () => {
    const w = (level: "nisko" | "umjereno") => ({ ...sample, irrigation: { kind: "offseason" as const }, warnings: { ...sample.warnings, warnings: [{ kind: "pepelnica" as const, level, dates: [TODAY], source: "x", index: 40 }] } });
    expect(dayVerdict(w("umjereno"))).toMatch(/Indeks pepelnice je umjeren\.$/);
    expect(weekVerdict(w("umjereno"))).toBe("Topla sedmica sa 2 kišna dana.");
    const both = { ...w("umjereno"), warnings: { ...sample.warnings, warnings: [...w("umjereno").warnings.warnings, ...sample.warnings.warnings] } };
    expect(weekVerdict(both)).toMatch(/Srijeda nosi glavni rizik\.$/);
    expect(dayVerdict(w("nisko"))).toMatch(/nema upozorenja/);
  });
  it("missing numbers are skipped, never printed as 0", () => {
    const w = (kind: "frost" | "heat" | "pepelnica" | "krastavost") => ({ ...sample, warnings: { ...sample.warnings, warnings: [{ kind, level: "umjereno" as const, dates: ["2026-05-20"], source: "x" }] } });
    for (const k of ["pepelnica", "krastavost"] as const) expect(weekLines(w(k)).some((l) => l.tone === "melon")).toBe(false);
    expect(weekLines(w("frost"))[0].text).toBe("Mraz, srijeda.");
    expect(weekLines(w("heat"))[0].text).toBe("Vrućina, srijeda.");
    expect(weekLines(w("frost")).some((l) => l.tag === "NEMA")).toBe(false);
    expect(dayVerdict(w("heat"))).toMatch(/Sutra se očekuje vrućina, a zaliti/);
  });
  it("empty days7 gives an empty week verdict; inDays 7 counts days", () => {
    expect(weekVerdict({ ...sample, days7: [] })).toBe("");
    const s = { ...sample, irrigation: { kind: "soon" as const, inDays: 7, amountMm: 25, soilWaterShare: 0.7, skippedDays: 0 } };
    expect(dayVerdict(s)).toMatch(/zaliti treba za 7 dana\.$/);
    expect(weekLines(s)).toContainEqual({ tag: "ZA 7 DANA", tone: "blue", text: "Navodnjavanje za 7 dana: oko 25 mm." });
  });
  it("irrigationDefaultMm rounds to 5 and clamps", () => {
    expect(irrigationDefaultMm({ kind: "soon", inDays: 3, amountMm: 27, soilWaterShare: 0.7, skippedDays: 0 })).toBe(25);
    expect(irrigationDefaultMm({ kind: "now", amountMm: 140, soilWaterShare: 0.2, skippedDays: 0 })).toBe(100);
    expect(irrigationDefaultMm({ kind: "unknown", skippedDays: 9 })).toBe(20);
  });
});
