// Disease risk maths only: no product names, doses or spray timing. Constants and sources live in agro-params.ts.
// Hours are grouped by the local date string (time.slice(0, 10)), never by a browser-time-zone Date.
import type { Hour } from "../map/api";
import { DOWNY_310, POWDERY_UCD, SCAB_MILLS, WET_BREAK_JOIN_H, WET_RH } from "./agro-params";

const month = (date: string) => Number(date.slice(5, 7));

export function isWet(h: Hour): boolean {
  return (h.rainMm ?? 0) > 0 || (h.rh ?? 0) >= WET_RH;
}

export interface WetEvent { start: string; end: string; wetHours: number; meanC: number }

/** Wet runs; a dry break of WET_BREAK_JOIN_H hours or less joins neighbours. wetHours counts wet hours only.
 *  Hourly data is assumed contiguous. meanC covers every hour from start to end, joined dry hours included.
 *  An hour with both rain and rh missing is unknown: it ends the event instead of joining it. */
export function wetEvents(hours: Hour[]): WetEvent[] {
  const out: WetEvent[] = [];
  let first = -1;
  let last = -1;
  let wet = 0;
  const close = () => {
    if (first < 0) return;
    const ts = hours.slice(first, last + 1).flatMap((h) => (h.tC == null ? [] : [h.tC]));
    out.push({ start: hours[first].time, end: hours[last].time, wetHours: wet, meanC: ts.length ? ts.reduce((a, b) => a + b, 0) / ts.length : NaN });
    first = -1;
    wet = 0;
  };
  hours.forEach((h, i) => {
    if (h.rainMm == null && h.rh == null) return close();
    if (!isWet(h)) return;
    if (first >= 0 && i - last - 1 > WET_BREAK_JOIN_H) close();
    if (first < 0) first = i;
    last = i;
    wet++;
  });
  close();
  return out;
}

/** Dates D where some 24 h window ending in D has rain >= 10 mm and mean T >= 10 C (3-10 rule, month gated by D). */
export function downyPrimary310(hours: Hour[]): string[] {
  const span = DOWNY_310.windowDays * 24;
  const dates = new Set<string>();
  hours.forEach((h, i) => {
    const d = h.time.slice(0, 10);
    if (dates.has(d) || !DOWNY_310.months.includes(month(d))) return;
    const w = hours.slice(Math.max(0, i - span + 1), i + 1);
    if (w.some((x) => x.rainMm == null)) return; // missing rain is unknown, the window can claim neither met nor not met
    const rain = w.reduce((s, x) => s + x.rainMm!, 0);
    const ts = w.flatMap((x) => (x.tC == null ? [] : [x.tC]));
    if (ts.length && rain >= DOWNY_310.rainMm && ts.reduce((a, b) => a + b, 0) / ts.length >= DOWNY_310.tMeanC) dates.add(d);
  });
  return [...dates];
}

export interface PowderyDay { date: string; index: number }

/** UC Davis risk index. Empty until 3 qualifying days in a row start it; days without any temperature are skipped. */
export function powderyIndex(hours: Hour[]): PowderyDay[] {
  const byDate = new Map<string, Hour[]>();
  for (const h of hours) {
    const d = h.time.slice(0, 10);
    const day = byDate.get(d);
    if (day) day.push(h);
    else byDate.set(d, [h]);
  }
  const P = POWDERY_UCD;
  const out: PowderyDay[] = [];
  let streak = 0;
  let index: number | null = null;
  for (const [date, hs] of byDate) {
    // a day with no temperature at all is unknown: it neither changes the index nor resets the start streak
    if (!P.months.includes(month(date)) || hs.every((h) => h.tC == null)) continue;
    let run = 0;
    let best = 0;
    for (const h of hs) {
      run = h.tC != null && h.tC >= P.lowC && h.tC <= P.highC ? run + 1 : 0;
      best = Math.max(best, run);
    }
    const qualifies = best >= P.minHours;
    if (index === null) {
      streak = qualifies ? streak + 1 : 0;
      if (streak < P.startDays) continue;
      index = P.startIndex;
    } else {
      const hot = hs.some((h) => h.tC != null && h.tC >= P.hotC);
      index = Math.min(100, Math.max(0, index + (qualifies ? P.add : -P.sub) - (hot ? P.hotSub : 0)));
    }
    out.push({ date, index });
  }
  return out;
}

export interface ScabInfection { event: WetEvent; severity: "slaba" | "umjerena" | "jaka" }

/** Revised Mills: light column only, so every infection is "slaba". Linear interpolation between table rows. */
export function appleScab(hours: Hour[]): ScabInfection[] {
  const rows = SCAB_MILLS.table;
  if (!SCAB_MILLS.enabled || !rows.length) return [];
  const need = (t: number) => {
    const i = rows.findIndex((r, k) => t >= r.tC && (k === rows.length - 1 || t <= rows[k + 1].tC));
    if (i < 0 || t > rows[rows.length - 1].tC) return Infinity;
    const a = rows[i];
    const b = rows[i + 1] ?? a;
    return b.tC === a.tC ? a.light : a.light + ((b.light - a.light) * (t - a.tC)) / (b.tC - a.tC);
  };
  return wetEvents(hours)
    .filter((e) => SCAB_MILLS.months.includes(month(e.start)) && e.wetHours >= need(e.meanC))
    .map((event) => ({ event, severity: "slaba" as const }));
}
