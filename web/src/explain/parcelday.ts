// Bosnian Danas / week text for Moja parcela, template text (šablonski tekst, procjena). Risk and water only, never products or doses.
import { dli } from "../analysis/agroforecast";
import { FROST_NIGHT_SHARE } from "../analysis/agro-params";
import { FROST_C, HEAT_C, WINTER_FROST, winterHardened } from "../analysis/frost";
import { workDay, type ParcelDay } from "../analysis/parcelday";
import type { FrostNight } from "../analysis/agroforecast";
import type { ParcelWarning, WarningKind } from "../analysis/warnings";
import type { AgroDay } from "../map/api";
import { ensembleNote, et0Line, frostPct, frostNightLine, gddLine, lightLine, soilLine } from "./agroforecast";
import { cropAfterZa } from "./templates";
import { ADVISOR_NOTE, DISABLED_LINE, IRRIGATION_LIMITS, NO_RULES, irrigationLine, plural, warningLine } from "./warnings";

export type Tone = "melon" | "blue" | "plain";
export type DayItemKind = WarningKind | "irrigation" | "frostheat" | "norules";
export interface DayItem { kind: DayItemKind; tag: string; tone: Tone; title: string; body: string }
/** The advisor note belongs right under a disease or mildew item and nowhere else. */
export const itemNote = (it: DayItem): string | null => (it.kind === "plamenjaca" || it.kind === "pepelnica" || it.kind === "krastavost" ? ADVISOR_NOTE : null);
export interface WeekLine { tag: string; tone: Tone; text: string }
export interface WeekColumn { date: string; label: string; aria: string; maxC: number; minC: number; rainMm: number; rainShare: number; capped: boolean; highlight: boolean }

const WEEKDAY = ["nedjelja", "ponedjeljak", "utorak", "srijeda", "četvrtak", "petak", "subota"];
const GENITIVE = ["nedjelje", "ponedjeljka", "utorka", "srijede", "četvrtka", "petka", "subote"];
const SHORT = ["Ned", "Pon", "Uto", "Sri", "Čet", "Pet", "Sub"];
const RAIN_DAY_MM = 2;
const WET_MM = 10;
const RAIN_CAP_MM = 20; // the bar scale stops here; a capped bar is marked and the note under the row says so
export const RAIN_CAP_NOTE = "Pun stubić znači 20 mm ili više.";
const dow = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const n0 = (x: number) => String(Math.round(x)).replace("-", "−");
const dec = (x: number | null) => (x === null ? "–" : String(Math.round(x * 10) / 10).replace(".", ",").replace("-", "−"));
const dm = (iso: string) => `${Number(iso.slice(8, 10))}. ${Number(iso.slice(5, 7))}.`;
const rainOf = (d: AgroDay | undefined) => d?.rainMm ?? 0;

const wd = (iso: string) => WEEKDAY[dow(iso)];
const dayWord = (iso: string, today: string) => {
  const k = daysBetween(today, iso);
  return k === 0 ? "danas" : k === 1 ? "sutra" : wd(iso);
};
const extra = (n: number) => (n > 0 ? ` i još ${n} ${plural(n, "dan", "dana", "dana")}` : "");
const colLabel = (date: string, today: string) => (date === today ? "Danas" : `${SHORT[dow(date)]} ${Number(date.slice(8, 10))}.`);

/** Warnings that still matter: the last date is today or later. */
const live = (d: ParcelDay) => d.warnings.warnings.filter((w) => (w.dates.at(-1) as string) >= d.today);
const firstDate = (w: ParcelWarning, today: string) => w.dates.find((x) => x >= today) as string;
const tone = (w: ParcelWarning): Tone => (w.level === "nisko" ? "plain" : "melon");
const isAlert = (w: ParcelWarning) => w.kind === "frost" || w.kind === "heat";
/** Warnings that make the verdicts say something; nisko stays quiet. */
const isEvent = (w: ParcelWarning) => w.level !== "nisko";
/** inDays 7 would repeat today's weekday, so from 7 on the text counts days. */
const waterWhen = (inDays: number, today: string) => (inDays === 1 ? "sutra" : inDays >= 7 ? `za ${inDays} dana` : `do ${GENITIVE[dow(addDays(today, inDays))]}`);

const tomorrowOrSpan = (inDays: number) => (inDays === 1 ? "SUTRA" : `ZA ${inDays} DANA`);
const strip = (s: string) => cap(s.replace(/^Procjena(, prognoza)?: /, ""));
const TITLE: Record<string, string> = { plamenjaca: "Plamenjača", pepelnica: "Pepelnica", krastavost: "Krastavost", frost: "Mraz (vazduh na 2 m)", heat: "Vrućina" };

function warningItem(w: ParcelWarning, d: ParcelDay): DayItem {
  const day = firstDate(w, d.today);
  const title = w.kind === "pepelnica" ? TITLE.pepelnica : `${TITLE[w.kind]}, ${dayWord(day, d.today)}`;
  const body =
    w.kind === "plamenjaca" && w.forecast
      ? `Oko ${n0(rainOf(d.days7.find((x) => x.date === day)))} mm kiše pri više od 10 °C. To je rizik po pravilu 3-10, ne nalaz bolesti.`
      : strip(warningLine(w, d.cropId));
  return { kind: w.kind, tag: w.level.toUpperCase(), tone: tone(w), title, body };
}

function irrigationItem(d: ParcelDay): DayItem | null {
  const s = d.irrigation;
  if (s.kind === "offseason") return null;
  const base = { kind: "irrigation" as const, title: "Navodnjavanje", body: strip(irrigationLine(s)) };
  if (s.kind === "now") return { ...base, tag: "DANAS", tone: "blue" };
  if (s.kind === "soon") return { ...base, tag: tomorrowOrSpan(s.inDays), tone: "blue" };
  const tag = { none: "NIJE POTREBNO", unknown: "NEPOZNATO", uskoro: "USKORO" }[s.kind];
  return { ...base, tag, tone: "plain" };
}

/** Ensemble-only frost: the night inside days7 with the largest share of members below the frost limit, from 5 %. */
const ensembleNight = (d: ParcelDay) =>
  d.frostNights.filter((n) => n.share >= 0.05).reduce<FrostNight | undefined>((a, n) => (!a || n.share > a.share ? n : a), undefined);
const nightLevel = (n: FrostNight) => (n.share >= FROST_NIGHT_SHARE.visoko ? "VISOKO" : n.share >= FROST_NIGHT_SHARE.umjereno ? "UMJERENO" : "NISKO");
const nightTone = (n: FrostNight): Tone => (nightLevel(n) === "NISKO" ? "plain" : "melon");

/** Frost the crop's hardened winter tolerates: at or below FROST_C but above its winter limit, so no warning fired. */
function toleratedFrost(d: ParcelDay): string | null {
  const cold = d.days7.filter((x) => x.minC <= FROST_C && winterHardened(d.cropId, x.date));
  if (!cold.length) return null;
  const min = Math.min(...cold.map((x) => x.minC));
  return `Mraz do ${n0(min)} °C (vazduh na 2 m). Za ${cropAfterZa(d.cropId)} je to podnošljivo, zimi strada tek od ${n0(WINTER_FROST[d.cropId].limitC)} °C.`;
}

export function todayItems(d: ParcelDay): DayItem[] {
  const items: DayItem[] = [];
  const alert = live(d).find(isAlert);
  const top = d.warnings.noRules ? undefined : live(d)[0];
  if (d.warnings.noRules) items.push({ kind: "norules", tag: "NEMA PRAVILA", tone: "plain", title: "Pravila za kulturu", body: NO_RULES });
  else if (top) items.push(warningItem(top, d));
  const irr = irrigationItem(d);
  if (irr) items.push(irr);
  if (alert) {
    if (alert !== top) items.push(warningItem(alert, d));
  } else {
    const night = ensembleNight(d);
    const tolerated = toleratedFrost(d);
    items.push(
      night
        ? { kind: "frostheat", tag: nightLevel(night), tone: nightTone(night), title: "Mraz", body: `${cap(frostNightLine(night) as string)}.` }
        : tolerated
          ? { kind: "frostheat", tag: "NISKO", tone: "plain", title: "Mraz", body: tolerated }
          : { kind: "frostheat", tag: "NEMA", tone: "plain", title: "Bez mraza i vrućine", body: `Ni mraza ni dana iznad ${HEAT_C} °C u narednih 7 dana.` },
    );
  }
  return items.slice(0, 3);
}

const clauseOf = (w: ParcelWarning, today: string): string => {
  const day = cap(dayWord(firstDate(w, today), today));
  if (w.kind === "plamenjaca") return `${day} kiša može otvoriti prvu zarazu plamenjačom`;
  if (w.kind === "frost") return `${day} se očekuje mraz (vazduh na 2 m)`;
  if (w.kind === "heat") return `${day} se očekuje vrućina${w.extremeC === undefined ? "" : ` do ${n0(w.extremeC)} °C`}`;
  if (w.kind === "pepelnica") return `indeks pepelnice je ${w.level === "visoko" ? "visok" : "umjeren"}`;
  return `${day} lišće jabuke može ostati vlažno dovoljno dugo za krastavost`;
};

export function dayVerdict(d: ParcelDay): string {
  const t = d.days7[0];
  const span = t ? `od ${n0(t.minC)} do ${n0(t.maxC)} °C` : "";
  const weather = {
    unknown: "",
    hot: `Vruć dan, do ${n0(t?.maxC ?? 0)} °C.`,
    frost: `Dan sa mrazom, ${span}, radove na parceli ostavite za topliji dan.`,
    cold: `Hladan dan, ${span}, radove na parceli ostavite za topliji dan.`,
    rain: `Kišovit dan, oko ${n0(rainOf(t))} mm kiše, do ${n0(t?.maxC ?? 0)} °C.`,
    soft: `Suh i topao dan poslije jučerašnje kiše, ${span}, zemlja je meka i dobra za obradu.`,
    good: `Suh dan, ${span}, dobar za radove na parceli.`,
  }[workDay(t, d.yesterday)];
  const w = live(d).find(isEvent);
  const s = d.irrigation;
  const water = s.kind === "now" ? "zaliti treba danas" : s.kind === "soon" ? `zaliti treba ${waterWhen(s.inDays, d.today)}` : "";
  // an ensemble frost night of umjereno or more is named whenever no frost or heat warning already speaks
  const night = live(d).some(isAlert) ? undefined : ensembleNight(d);
  const frost = night && nightLevel(night) !== "NISKO" ? `${dayWord(night.date, d.today)} ima hladnu noć blizu nule (do +2 °C na 2 m), mraz pri tlu je moguć, oko ${frostPct(night.share)} % varijanti prognoze` : "";
  const parts = [w && clauseOf(w, d.today), frost, water].filter(Boolean) as string[];
  // the water half is only claimed when the balance really ran and the crop has rules
  const sure = !d.warnings.noRules && (s.kind === "none" || s.kind === "offseason");
  const calm = sure ? "Za narednih 7 dana nema upozorenja ni potrebe za zalivanjem." : "Za narednih 7 dana nema upozorenja po našim pravilima.";
  const second = parts.length ? `${cap(parts.join(", a "))}.` : calm;
  return [weather, second].filter(Boolean).join(" ");
}

export function weekVerdict(d: ParcelDay): string {
  if (!d.days7.length) return "";
  const mean = d.days7.reduce((s, x) => s + x.maxC, 0) / d.days7.length;
  const word = mean >= 22 ? "Topla" : mean <= 10 ? "Hladna" : "Blaga";
  const r = d.days7.filter((x) => rainOf(x) >= RAIN_DAY_MM).length;
  const rain = r === 0 ? "bez kiše" : r === 1 ? "sa jednim kišnim danom" : `sa ${r} ${r <= 4 ? "kišna dana" : "kišnih dana"}`;
  // the powdery index is not tied to one day, so it never names the risky day
  const w = live(d).find((x) => isEvent(x) && x.kind !== "pepelnica");
  return `${word} sedmica ${rain}.${w ? ` ${cap(wd(firstDate(w, d.today)))} nosi glavni rizik.` : ""}`;
}

export function weekColumns(d: ParcelDay): WeekColumn[] {
  const warned = new Set(d.warnings.warnings.filter((w) => w.forecast || isAlert(w)).flatMap((w) => w.dates));
  return d.days7.map((x) => {
    const rain = rainOf(x);
    return {
      date: x.date,
      label: colLabel(x.date, d.today),
      aria: `${wd(x.date)} ${dm(x.date)}: najviše ${n0(x.maxC)} °C, najniže ${n0(x.minC)} °C, kiša ${n0(rain)} mm`,
      maxC: x.maxC,
      minC: x.minC,
      rainMm: rain,
      rainShare: Math.min(rain, RAIN_CAP_MM) / RAIN_CAP_MM,
      capped: rain >= RAIN_CAP_MM,
      highlight: warned.has(x.date) || rain >= WET_MM,
    };
  });
}

const upTo = (c: number | undefined) => (c === undefined ? "" : `: do ${n0(c)} °C`);
/** null when the number the line is about is missing: a line never prints a made-up 0. */
function weekLine(w: ParcelWarning, d: ParcelDay): WeekLine | null {
  const dates = w.dates.filter((x) => x >= d.today);
  const when = `${wd(dates[0])}${extra(dates.length - 1)}`;
  const hours = Math.round(w.wetHours ?? 0);
  const text =
    w.kind === "plamenjaca" ? `Plamenjača, ${when}: oko ${n0(rainOf(d.days7.find((x) => x.date === dates[0])))} mm kiše, uslovi za prvu zarazu.`
    : w.kind === "pepelnica" ? (w.index === undefined ? null : `Pepelnica: indeks ${w.index} od 100.`)
    : w.kind === "krastavost" ? (w.wetHours === undefined ? null : `Krastavost, ${when}: lišće vlažno oko ${hours} ${plural(hours, "sat", "sata", "sati")}.`)
    : w.kind === "frost" ? `Mraz, ${when}${w.extremeC === undefined ? "" : `: do ${n0(w.extremeC)} °C (vazduh na 2 m)`}.`
    : `Vrućina, ${when}${upTo(w.extremeC)}.`;
  return text === null ? null : { tag: w.level.toUpperCase(), tone: tone(w), text };
}

export function weekLines(d: ParcelDay): WeekLine[] {
  const out = live(d).map((w) => weekLine(w, d)).filter((l): l is WeekLine => l !== null);
  const s = d.irrigation;
  if (s.kind === "now") out.push({ tag: "DANAS", tone: "blue", text: `Navodnjavanje danas: oko ${s.amountMm} mm.` });
  else if (s.kind === "soon") out.push({ tag: tomorrowOrSpan(s.inDays), tone: "blue", text: `Navodnjavanje ${waterWhen(s.inDays, d.today)}: oko ${s.amountMm} mm.` });
  else if (s.kind === "none") out.push({ tag: "NIJE POTREBNO", tone: "plain", text: "Navodnjavanje nije potrebno u narednih 7 dana." });
  if (!live(d).some(isAlert)) {
    const night = ensembleNight(d);
    const tolerated = toleratedFrost(d);
    out.push(
      night ? { tag: nightLevel(night), tone: nightTone(night), text: `${cap(frostNightLine(night) as string)}.` }
      : tolerated ? { tag: "NISKO", tone: "plain", text: tolerated }
      : { tag: "NEMA", tone: "plain", text: `Mraz (vazduh na 2 m) i vrućina iznad ${HEAT_C} °C.` },
    );
  }
  return out;
}

export function dayMore(d: ParcelDay): string[] {
  const k = d.irrigation.kind;
  const lines = k === "now" || k === "soon" || k === "none" ? [IRRIGATION_LIMITS] : [];
  lines.push(ADVISOR_NOTE);
  lines.push(d.ensembleMembers > 0 ? `Izvori: prognoza Open-Meteo, ${ensembleNote(d.ensembleMembers)}.` : "Izvor: prognoza Open-Meteo.");
  if (d.warnings.disabled.length) lines.push(DISABLED_LINE);
  return lines;
}

export function weekMore(d: ParcelDay, all: AgroDay[]) {
  const ahead = all.filter((x) => !x.past);
  const rows = ahead.map((x) => ({
    label: colLabel(x.date, d.today),
    maxC: n0(x.maxC),
    minC: n0(x.minC),
    rainMm: dec(x.rainMm),
    et0Mm: dec(x.et0Mm),
    dli: x.radiationMJ === null ? "–" : dec(dli(x.radiationMJ)),
  }));
  const lines = [gddLine(d.gdd), et0Line(all), ahead[0] ? lightLine(ahead[0]) : null, d.soil ? soilLine(d.soil) : null, ...d.frostNights.map((n) => frostNightLine(n))];
  return { rows, lines: lines.filter((l): l is string => l !== null) };
}

/** Advised amount rounded to 5 mm and clamped to 5..100; 20 when there is no amount. */
export function irrigationDefaultMm(s: ParcelDay["irrigation"]): number {
  return "amountMm" in s ? Math.min(100, Math.max(5, Math.round(s.amountMm / 5) * 5)) : 20;
}
