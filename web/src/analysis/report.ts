// Numbers for the daily parcel report: main risk (frost > ground frost > heat > disease), 7-day water balance (rain minus ET0), NDVI age, last diary entries. No text here.
import type { DiaryEntry } from "../data/diary";
import type { NdviPoint } from "./ndvi";
import { FROST_NIGHT_SHARE } from "./agro-params";
import type { FrostNight } from "./agroforecast";
import type { ParcelDay } from "./parcelday";
import type { ParcelWarning } from "./warnings";

export type ReportRisk =
  | { kind: "frost" | "heat" | "disease"; warning: ParcelWarning }
  | { kind: "groundfrost"; night: FrostNight }
  | { kind: "none" };

const DISEASE = new Set(["plamenjaca", "pepelnica", "krastavost"]);
const DIARY_LINES = 3;
const dayNum = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 864e5;

/** Warnings whose last date is today or later. */
const live = (d: ParcelDay) => d.warnings.warnings.filter((w) => (w.dates.at(-1) as string) >= d.today);

/** Frost warning first, then an ensemble night of "umjereno" or more (ground frost), then heat, then a disease warning above "nisko". */
export function mainRisk(d: ParcelDay): ReportRisk {
  const w = live(d);
  const frost = w.find((x) => x.kind === "frost");
  if (frost) return { kind: "frost", warning: frost };
  const night = d.frostNights.filter((n) => n.share >= FROST_NIGHT_SHARE.umjereno).reduce<FrostNight | undefined>((a, n) => (!a || n.share > a.share ? n : a), undefined);
  if (night) return { kind: "groundfrost", night };
  const heat = w.find((x) => x.kind === "heat");
  if (heat) return { kind: "heat", warning: heat };
  const disease = w.find((x) => DISEASE.has(x.kind) && x.level !== "nisko");
  return disease ? { kind: "disease", warning: disease } : { kind: "none" };
}

/** Next days rain minus ET0 in mm, only over days that have both numbers; null when no day does. */
export function waterBalance(d: ParcelDay): { rainMm: number; et0Mm: number; days: number; netMm: number } | null {
  const ok = d.days7.filter((x) => x.rainMm !== null && x.et0Mm !== null);
  if (!ok.length) return null;
  const rainMm = ok.reduce((s, x) => s + (x.rainMm as number), 0);
  const et0Mm = ok.reduce((s, x) => s + (x.et0Mm as number), 0);
  return { rainMm, et0Mm, days: ok.length, netMm: rainMm - et0Mm };
}

export const ndviAgeDays = (last: NdviPoint | undefined, today: string): number | null => (last ? Math.round(dayNum(today) - dayNum(last.date)) : null);

/** Newest entries up to today, no notes and no products (the report never repeats them). */
export const recentDiary = (entries: DiaryEntry[], today: string): Pick<DiaryEntry, "date" | "kind" | "amount">[] =>
  entries
    .filter((e) => e.date <= today)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    .slice(0, DIARY_LINES)
    .map(({ date, kind, amount }) => ({ date, kind, ...(amount ? { amount } : {}) }));
