// FAO-56 daily soil water balance (root-zone depletion Dr) and water-only irrigation advice.
// Thresholds are "privremeno, čeka potvrdu agronoma". Output is data, never products or doses.
import { BALANCE_START, CROP_WATER, EFFECTIVE_RAIN_ET0_SHARE, IRRIGATION_MONTHS, ROOT_DEPTH_M, SOIL_TAW_M3M3, type CropWater } from "./agro-params";
import type { AgroDay, SeasonDay } from "../map/api";

export interface BalanceDay { date: string; kc: number; etcMm: number; peMm: number; drMm: number }
/** skippedDays: days from BALANCE_START to the horizon end without both rain and ET0. */
export type IrrigationStatus =
  | { kind: "now"; amountMm: number; skippedDays: number; soilWaterShare: number }
  | { kind: "soon"; inDays: number; amountMm: number; skippedDays: number; soilWaterShare: number }
  | { kind: "none"; skippedDays: number; soilWaterShare: number }
  | { kind: "unknown"; skippedDays: number }
  | { kind: "offseason" }
  | { kind: "uskoro" };

const HORIZON_DAYS = 7;
const MAX_LATE_START_DAYS = 3; // first usable day more than this after BALANCE_START: the start state is unknown
const MAX_SKIPPED_DAYS = 5;
const dayNum = (date: string) => {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / 86_400_000;
};
const addDays = (date: string, n: number) => new Date((dayNum(date) + n) * 86_400_000).toISOString().slice(0, 10);

/** FAO-56 Kc curve: ini, linear development (eq. 66), mid, linear late; before start kcIni, after end kcEnd. */
export function kcOn(date: string, w: CropWater): number {
  const i = dayNum(date) - dayNum(`${date.slice(0, 4)}-${w.start}`);
  const [ini, dev, mid, late] = w.lengths;
  if (i < ini) return w.kcIni;
  if (i < ini + dev) return w.kcIni + ((i - ini) / dev) * (w.kcMid - w.kcIni);
  if (i < ini + dev + mid) return w.kcMid;
  if (i < ini + dev + mid + late) return w.kcMid + ((i - ini - dev - mid) / late) * (w.kcEnd - w.kcMid);
  return w.kcEnd;
}

const rawMm = (w: CropWater) => w.p * 1000 * SOIL_TAW_M3M3 * ROOT_DEPTH_M;
const tawMm = () => 1000 * SOIL_TAW_M3M3 * ROOT_DEPTH_M;

/** Dr starts at 0 on the first day (field capacity), is clamped to 0..TAW. Rain under 0.2 x ET0 is ignored (FAO-56 ch. 8). Irrigation I reduces Dr on its date (eq. 85); gap-day taps carry forward. */
export function runBalance(days: { date: string; rainMm: number; et0Mm: number }[], w: CropWater, irrigations: { date: string; mm: number }[] = []): BalanceDay[] {
  let dr = 0, prev = "";
  return days.map(({ date, rainMm, et0Mm }, i) => {
    const kc = kcOn(date, w);
    const etcMm = kc * et0Mm;
    const peMm = rainMm >= EFFECTIVE_RAIN_ET0_SHARE * et0Mm ? rainMm : 0;
    // a tap on a day without a row (no ET0 or rain) carries to the next row; taps after the last row go to the last row
    const last = i === days.length - 1;
    const iMm = irrigations.reduce((t, e) => (e.date > prev && (e.date <= date || last) ? t + e.mm : t), 0);
    prev = date;
    dr = Math.min(tawMm(), Math.max(0, dr + etcMm - peMm - iMm));
    return { date, kc, etcMm, peMm, drMm: dr };
  });
}

// cropWater is injectable for tests only.
export function irrigationAdvice(cropId: string, today: string, season: SeasonDay[], forecast: AgroDay[], cropWater: Record<string, CropWater> = CROP_WATER, irrigations: { date: string; mm: number }[] = []): IrrigationStatus {
  const w = cropWater[cropId];
  if (!w) return { kind: "uskoro" };
  if (!IRRIGATION_MONTHS.includes(Number(today.slice(5, 7)))) return { kind: "offseason" };
  const byDate = new Map<string, { date: string; rainMm: number | null; et0Mm: number | null }>();
  const usable = (d: { rainMm: number | null; et0Mm: number | null }) => d.rainMm !== null && d.et0Mm !== null;
  // forecast last, so it wins, but only with both values: a forecast hole never erases an archive day
  for (const d of [...season, ...forecast]) if (usable(d) || !byDate.has(d.date)) byDate.set(d.date, d);
  const start = `${today.slice(0, 4)}-${BALANCE_START}`;
  const end = addDays(today, HORIZON_DAYS);
  // A day with missing ET0 or rain is skipped, never invented.
  const days = [...byDate.values()]
    .filter((d) => d.date >= start && d.date <= end && usable(d))
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .map((d) => ({ date: d.date, rainMm: d.rainMm as number, et0Mm: d.et0Mm as number }));
  const skippedDays = dayNum(end) - dayNum(start) + 1 - days.length;
  if (!days.length || dayNum(days[0].date) - dayNum(start) > MAX_LATE_START_DAYS || skippedDays > MAX_SKIPPED_DAYS) return { kind: "unknown", skippedDays };
  const rows = runBalance(days, w, irrigations.filter((e) => e.date >= start && e.date <= today));
  const balance = new Map(rows.map((b) => [b.date, b]));
  // days start at BALANCE_START and every kept day is <= end, so a row dated today or earlier exists unless the horizon is all future
  const nowRow = [...rows].reverse().find((b) => b.date <= today);
  const soilWaterShare = nowRow ? Math.round((1 - nowRow.drMm / tawMm()) * 100) / 100 : 1;
  const raw = rawMm(w);
  for (let d = 0; d <= HORIZON_DAYS; d++) {
    const b = balance.get(addDays(today, d));
    if (b && b.drMm > raw + 1e-9) {
      const amountMm = Math.round(b.drMm);
      return d === 0 ? { kind: "now", amountMm, skippedDays, soilWaterShare } : { kind: "soon", inDays: d, amountMm, skippedDays, soilWaterShare };
    }
  }
  return { kind: "none", skippedDays, soilWaterShare };
}
