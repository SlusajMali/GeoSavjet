import { describe, expect, it } from "vitest";
import { mainRisk, ndviAgeDays, recentDiary, waterBalance } from "../analysis/report";
import { parcelDay, type ParcelDay } from "../analysis/parcelday";
import type { DiaryEntry } from "../data/diary";
import type { AgroDay, AgroForecast, EnsembleTmin, Hour, SeasonDay } from "../map/api";
import type { ParcelFeed } from "../map/parcel-feed";
import { parcelReport, REPORT_LABEL } from "./report";
import { ADVISOR_NOTE } from "./warnings";

const add = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

function fc(today: string, o: { max?: number[]; min?: number[]; rain?: number[]; et0?: number | null; hourRain?: Record<string, number> } = {}): AgroForecast {
  const days: AgroDay[] = [];
  const hours: Hour[] = [];
  for (let i = -7; i < 16; i++) {
    const date = add(today, i);
    days.push({ date, minC: o.min?.[i] ?? 12, maxC: o.max?.[i] ?? 20, rainMm: o.rain?.[i] ?? 0, et0Mm: o.et0 === undefined ? 2 : o.et0, sunshineS: 36000, radiationMJ: 20, past: i < 0 });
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
const dayOf = (f: AgroForecast): ParcelDay => parcelDay({ today: TODAY, elevationM: 100, forecast: f, ensemble: ens(TODAY, 50), season: season(TODAY) } satisfies ParcelFeed, "vinova_loza", [])!;
const calm = dayOf(fc(TODAY));
const entry = (date: string, kind: DiaryEntry["kind"], extra: Partial<DiaryEntry> = {}): DiaryEntry => ({ id: `${date}${kind}`, parcelId: "p1", date, kind, createdAt: `${date}T00:00:00Z`, updatedAt: `${date}T00:00:00Z`, ...extra });
const base = { parcel: { cropId: "vinova_loza", cropLabel: "Vinova loza", municipality: "Podgorica" }, day: calm, diary: [] as DiaryEntry[] };
const flat = (r: ReturnType<typeof parcelReport>) => [r.title, r.dateLine, r.verdict, r.risk.text, ...r.sections.flatMap((s) => [s.title, ...s.lines]), ...r.diary, ...r.cannotSee].join("\n");

describe("report numbers", () => {
  it("orders risks frost > ground frost > heat > disease", () => {
    const warn = (kind: string, level = "visoko") => ({ kind, level, dates: [TODAY], source: "x" }) as ParcelDay["warnings"]["warnings"][number];
    const night = { date: TODAY, members: 50, below: 40, share: 0.8, soilFrost: true, sensitive: true };
    const d = (warnings: unknown[], frostNights: unknown[]) => ({ ...calm, warnings: { ...calm.warnings, warnings }, frostNights }) as ParcelDay;
    expect(mainRisk(d([warn("plamenjaca"), warn("heat"), warn("frost")], [night])).kind).toBe("frost");
    expect(mainRisk(d([warn("plamenjaca"), warn("heat")], [night])).kind).toBe("groundfrost");
    expect(mainRisk(d([warn("plamenjaca"), warn("heat")], [])).kind).toBe("heat");
    expect(mainRisk(d([warn("plamenjaca")], [])).kind).toBe("disease");
    expect(mainRisk(d([warn("plamenjaca", "nisko")], [{ ...night, share: 0.1 }])).kind).toBe("none");
    expect(mainRisk(d([{ ...warn("frost"), dates: ["2026-05-01"] }], [])).kind).toBe("none"); // past warning
  });

  it("water balance is rain minus ET0 over days that have both", () => {
    const d = dayOf(fc(TODAY, { rain: [0, 10, 4, 0, 0, 0, 0], et0: 2 }));
    expect(waterBalance(d)).toEqual({ rainMm: 14, et0Mm: 14, days: 7, netMm: 0 });
    expect(waterBalance(dayOf(fc(TODAY, { et0: null })))).toBeNull();
  });

  it("NDVI age and diary window", () => {
    expect(ndviAgeDays({ date: "2026-05-04", ndvi: 0.5 }, TODAY)).toBe(15);
    expect(ndviAgeDays(undefined, TODAY)).toBeNull();
    const list = [entry("2026-05-10", "obrada"), entry("2026-05-18", "berba", { note: "tajna" }), entry("2026-05-12", "prskanje", { product: "x" }), entry("2026-05-25", "obrada"), entry("2026-05-01", "obrada")];
    expect(recentDiary(list, TODAY).map((e) => e.date)).toEqual(["2026-05-18", "2026-05-12", "2026-05-10"]);
    expect(JSON.stringify(recentDiary(list, TODAY))).not.toMatch(/tajna|"product"/);
  });
});

describe("parcelReport", () => {
  it("calm day: fixed shape, verdict, no risk, template label", () => {
    const r = parcelReport(base);
    expect(r.generatedBy).toBe("template");
    expect(r.label).toBe(REPORT_LABEL);
    expect(r.title).toBe("Vinova loza, Podgorica");
    expect(r.dateLine).toBe("utorak, 19. maja");
    expect(r.risk).toMatchObject({ kind: "none" });
    expect(r.verdict).toMatch(/^Suh dan/);
    expect(r.sections.map((s) => s.key)).toEqual(["danas", "voda", "zastita", "satelit"]);
    expect(r.cannotSee.length).toBeGreaterThan(1);
  });

  it("uses the parcel name when it has one", () => {
    expect(parcelReport({ ...base, parcel: { ...base.parcel, name: "Gornja njiva" } }).title).toBe("Gornja njiva");
  });

  it("states the water balance from rain and ET0", () => {
    const w = parcelReport({ ...base, day: dayOf(fc(TODAY, { rain: [0, 10, 4, 0, 0, 0, 0] })) }).sections.find((s) => s.key === "voda")!;
    expect(w.lines[0]).toBe("Narednih 7 dana: kiša oko 14 mm, isparavanje oko 14 mm, pa će kiša i isparavanje biti izjednačeni.");
    const dry = parcelReport({ ...base, day: dayOf(fc(TODAY, { rain: [0, 0, 0, 0, 0, 0, 0] })) }).sections.find((s) => s.key === "voda")!;
    expect(dry.lines[0]).toMatch(/^Narednih 7 dana: kiša oko 0 mm, isparavanje oko \d+ mm, pa će tlu faliti oko \d+ mm\.$/);
  });

  it("says plainly when the balance cannot be made", () => {
    const w = parcelReport({ ...base, day: dayOf(fc(TODAY, { et0: null })) }).sections.find((s) => s.key === "voda")!;
    expect(w.lines[0]).toMatch(/ovo ne vidimo/);
  });

  it("frost leads the report and the day section", () => {
    const f = fc(TODAY, { min: [8, -3, 8, 8, 8, 8, 8], max: [20, 20, 20, 38, 20, 20, 20], rain: [0, 14, 0, 0, 0, 0, 0], hourRain: { "2026-05-20T00:00": 14 } });
    const r = parcelReport({ ...base, day: dayOf(f) });
    expect(r.risk.kind).toBe("frost");
    expect(r.risk.text).toMatch(/^Mraz moguć/);
    expect(r.verdict).toMatch(/mraz/);
  });

  it("protection part carries only existing weather wording plus the advisor note", () => {
    const rain = parcelReport({ ...base, day: dayOf(fc(TODAY, { rain: [0, 14, 6, 0, 0, 0, 1], hourRain: { "2026-05-20T00:00": 14 } })) });
    const z = rain.sections.find((s) => s.key === "zastita")!;
    expect(z.lines.some((l) => /plamenjač/.test(l))).toBe(true);
    expect(z.lines.at(-1)).toBe(ADVISOR_NOTE);
    expect(rain.risk.kind).toBe("disease");
    expect(parcelReport(base).sections.find((s) => s.key === "zastita")!.lines.at(-1)).toBe(ADVISOR_NOTE);
  });

  it("irrigation due today is the first thing to do besides the weather line", () => {
    const day: ParcelDay = { ...calm, irrigation: { kind: "now", amountMm: 25, skippedDays: 0, soilWaterShare: 0.4 } };
    const d = parcelReport({ ...base, day }).sections.find((s) => s.key === "danas")!;
    expect(d.lines).toContain("Zalijte danas, oko 25 mm.");
  });

  it("satellite: reading, stale warning, missing, zones", () => {
    const sat = (r: ReturnType<typeof parcelReport>) => r.sections.find((s) => s.key === "satelit")!.lines.join(" ");
    const split = (date: string) => ({ recent: [{ date, ndvi: 0.55 }], before: [], recentMean: 0.55, beforeMean: null });
    expect(sat(parcelReport({ ...base, ndvi: split("2026-05-15") }))).toMatch(/NDVI 0,55/);
    expect(sat(parcelReport({ ...base, ndvi: split("2026-05-15") }))).not.toMatch(/star/);
    expect(sat(parcelReport({ ...base, ndvi: split("2026-04-20") }))).toMatch(/Snimak je star 29 dana/);
    expect(sat(parcelReport({ ...base, ndvi: { recent: [], before: [], recentMean: null, beforeMean: null } }))).toMatch(/nema nijednog snimka/);
    expect(sat(parcelReport(base))).toMatch(/ovo ne vidimo/);
    expect(sat(parcelReport({ ...base, zones: { count: 4, weakCount: 1 } }))).toMatch(/Zone u obrisu: 4, od toga 1 slabije/);
  });

  it("diary: last 3 as date and kind, no notes or products, Zalio sam counted once", () => {
    const diary = [entry("2026-05-18", "navodnjavanje", { amount: { value: 20, unit: "mm" }, note: "tajna" }), entry("2026-05-12", "prskanje", { product: "x" }), entry("2026-05-10", "obrada"), entry("2026-05-01", "berba")];
    const r = parcelReport({ ...base, diary });
    expect(r.diary).toEqual(["ponedjeljak, 18. maja, navodnjavanje, 20 mm", "utorak, 12. maja, prskanje", "nedjelja, 10. maja, obrada"]);
    expect(flat(r)).not.toMatch(/tajna/);
    expect(r.sections.find((s) => s.key === "voda")!.lines.join(" ")).toMatch(/Zadnje navodnjavanje upisano: ponedjeljak, 18\. maja, 20 mm/);
    expect(parcelReport(base).diary).toEqual(["Dnevnik je prazan."]);
  });

  it("follows the copy rules", () => {
    const busy = parcelReport({ ...base, day: dayOf(fc(TODAY, { min: [8, -3, 8, 8, 8, 8, 8], rain: [0, 14, 6, 0, 0, 0, 1], hourRain: { "2026-05-20T00:00": 14 } })), ndvi: { recent: [{ date: "2026-04-20", ndvi: 0.4 }], before: [], recentMean: 0.4, beforeMean: null }, zones: { count: 2, weakCount: 0 }, diary: [entry("2026-05-18", "berba")] });
    for (const r of [busy, parcelReport(base)]) expect(flat(r)).not.toMatch(/—|\bzrak|\bAI\b/i);
  });
});
