// Bosnian daily report for one parcel, template text over numbers from analysis/report. Never AI, never products or doses.
import type { YearSplit } from "../analysis/ndvi";
import { workDay, type ParcelDay } from "../analysis/parcelday";
import { mainRisk, ndviAgeDays, recentDiary, waterBalance, type ReportRisk } from "../analysis/report";
import type { DiaryEntry } from "../data/diary";
import { frostNightLine, span } from "./agroforecast";
import { dayVerdict } from "./parcelday";
import { ndviLines } from "./parcel";
import { ADVISOR_NOTE, NO_RULES, dateList, irrigationLine, plural, warningLine } from "./warnings";

export const REPORT_LABEL = "Šablonski tekst iz prognoze, satelita i vašeg dnevnika";
export const STALE_NDVI_DAYS = 15; // a clear scene older than this is called old

export interface ReportInput {
  parcel: { name?: string; cropId: string; cropLabel: string; municipality: string }; // no coordinates
  day: ParcelDay;
  /** Zones inside the parcel outline, when the outline exists. */
  zones?: { count: number; weakCount: number };
  /** Undefined: not loaded yet. */
  ndvi?: YearSplit;
  /** Stored entries; pass withIrrigations(...) so Zalio sam shows up. The balance in `day` must come from balanceIrrigations(...). */
  diary: DiaryEntry[];
}
export interface ReportSection { key: "danas" | "voda" | "zastita" | "satelit"; title: string; lines: string[] }
export interface ParcelReport {
  title: string;
  dateLine: string;
  verdict: string;
  risk: { kind: ReportRisk["kind"]; text: string };
  sections: ReportSection[];
  diary: string[];
  cannotSee: string[];
  label: typeof REPORT_LABEL;
  generatedBy: "template";
}

const WEEKDAY = ["nedjelja", "ponedjeljak", "utorak", "srijeda", "četvrtak", "petak", "subota"];
export const dayName = (iso: string) => `${WEEKDAY[new Date(`${iso}T12:00:00Z`).getUTCDay()]}, ${dateList([iso])}`;
const n0 = (x: number) => String(Math.round(x)).replace("-", "−");
const dec = (x: number) => String(Math.round(x * 10) / 10).replace(".", ",");
const amountText = (a: DiaryEntry["amount"]) => (a ? `, ${dec(a.value)} ${a.unit}` : "");
const diaryLine = (e: Pick<DiaryEntry, "date" | "kind" | "amount">) => `${dayName(e.date)}, ${e.kind}${amountText(e.amount)}`;
const DISEASE = new Set(["plamenjaca", "pepelnica", "krastavost"]);

function riskText(r: ReportRisk, cropId: string): string {
  if (r.kind === "none") return "Nema izraženog rizika u narednih 7 dana.";
  if (r.kind === "groundfrost") return `${(frostNightLine(r.night) as string).replace(/^./, (c) => c.toUpperCase())}.`;
  return warningLine(r.warning, cropId);
}

function todayLines(d: ParcelDay): string[] {
  const lines: string[] = [
    {
      unknown: "Prognozu za danas nemamo, ovo ne vidimo.",
      hot: "Danas je vruće, radove na parceli obavite ujutro.",
      frost: "Danas je mraz, radove na parceli ostavite za topliji dan.",
      cold: "Danas je hladno, radove na parceli ostavite za topliji dan.",
      rain: "Danas je kiša, radove na parceli ostavite za suh dan.",
      soft: "Poslije jučerašnje kiše zemlja je meka, danas je dobar dan za obradu.",
      good: "Dan je suh, dobar za radove na parceli.",
    }[workDay(d.days7[0], d.yesterday)],
  ];
  if (d.irrigation.kind === "now") lines.push(`Zalijte danas, oko ${d.irrigation.amountMm} mm.`);
  return lines;
}

const balanceEnd = (net: number) => (Math.round(net) === 0 ? "pa će kiša i isparavanje biti izjednačeni." : net < 0 ? `pa će tlu faliti oko ${n0(-net)} mm.` : `pa tlu ostaje višak od oko ${n0(net)} mm.`);

function waterLines(d: ParcelDay, diary: DiaryEntry[]): string[] {
  const b = waterBalance(d);
  const lines = [
    b
      ? `${span(b.days).replace(/^u /, "").replace(/^./, (c) => c.toUpperCase())}: kiša oko ${n0(b.rainMm)} mm, isparavanje oko ${n0(b.et0Mm)} mm, ${balanceEnd(b.netMm)}`
      : "Za račun vode nemamo kišu i isparavanje, ovo ne vidimo.",
    irrigationLine(d.irrigation),
  ];
  const last = [...diary].filter((e) => e.kind === "navodnjavanje" && e.date <= d.today).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))[0];
  if (last) lines.push(`Zadnje navodnjavanje upisano: ${dayName(last.date)}${amountText(last.amount)}.`);
  return lines;
}

function protectionLines(d: ParcelDay, cropId: string): string[] {
  const live = d.warnings.warnings.filter((w) => DISEASE.has(w.kind) && (w.dates.at(-1) as string) >= d.today);
  const lines = live.map((w) => warningLine(w, cropId));
  if (!lines.length) {
    lines.push(d.warnings.noRules ? NO_RULES : d.warnings.diseaseRules ? `Po našim pravilima nema vremenskog rizika od bolesti ${span(7)}.` : "Za ovu kulturu još nemamo pravila za bolesti, ovo ne vidimo.");
  }
  return [...lines, ADVISOR_NOTE];
}

function satelliteLines(today: string, ndvi: YearSplit | undefined, zones: ReportInput["zones"]): string[] {
  const lines: string[] = [];
  if (!ndvi) lines.push("Satelitski snimak nije učitan, ovo ne vidimo.");
  else {
    lines.push(ndviLines(ndvi)[0]);
    const age = ndviAgeDays(ndvi.recent.at(-1), today);
    if (age !== null && age > STALE_NDVI_DAYS) lines.push(`Snimak je star ${age} ${plural(age, "dan", "dana", "dana")}, pa ne pokazuje današnje stanje.`);
  }
  if (zones) lines.push(`Zone u obrisu: ${zones.count}, od toga ${zones.weakCount} slabije od ostalih.`);
  return lines;
}

export function parcelReport(i: ReportInput): ParcelReport {
  const { day, parcel } = i;
  return {
    title: parcel.name ?? `${parcel.cropLabel}, ${parcel.municipality}`,
    dateLine: dayName(day.today),
    verdict: dayVerdict(day),
    risk: (() => { const r = mainRisk(day); return { kind: r.kind, text: riskText(r, parcel.cropId) }; })(),
    sections: [
      { key: "danas", title: "Šta uraditi danas", lines: todayLines(day) },
      { key: "voda", title: "Voda", lines: waterLines(day, i.diary) },
      { key: "zastita", title: "Zaštita", lines: protectionLines(day, parcel.cropId) },
      { key: "satelit", title: "Satelit", lines: satelliteLines(day.today, i.ndvi, i.zones) },
    ],
    diary: (() => { const r = recentDiary(i.diary, day.today); return r.length ? r.map(diaryLine) : ["Dnevnik je prazan."]; })(),
    cannotSee: [
      "Ne vidimo bolesti i štetočine na licu mjesta, ni stanje tla na vašoj parceli.",
      "Prognoza važi za ćeliju modela od 1 do 11 km, ne za samu parcelu.",
      "Zalivanja koja niste upisali ne vidimo.",
    ],
    label: REPORT_LABEL,
    generatedBy: "template",
  };
}
