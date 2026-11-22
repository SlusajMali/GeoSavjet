// Derived numbers from the Open-Meteo forecast for "Moja parcela": ensemble frost chance, GDD, heat stress, light, soil.
// Dates are grouped by the local date string (time.slice(0, 10)), never through new Date() in the browser zone.
import { DRY_AIR_VPD_KPA, ENSEMBLE_FROST_C, GDD_BASE_C, GDD_VINE_TMAX_CAP_C, PAR_MOL_PER_MJ, PAR_SHARE } from "./agro-params";
import { FROST_SENSITIVE_MONTHS, HEAT_C } from "./frost";
import type { AgroDay, EnsembleTmin, Hour, SeasonDay } from "../map/api";

const round = (x: number, d = 1) => Math.round(x * 10 ** d) / 10 ** d;
const day = (t: string) => t.slice(0, 10);
const prevDate = (iso: string) => new Date(Date.parse(`${iso}T00:00:00Z`) - 864e5).toISOString().slice(0, 10);
const mean = (a: number[]) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);

export interface FrostNight { date: string; members: number; below: number; share: number; soilFrost: boolean; sensitive: boolean }

/** Night of D = local D-1 18:00 to D 08:00, only nights after today. Members with no value in the window are left out; nights with none are omitted. */
export function frostProbability(e: EnsembleTmin, hours: Hour[], cropId: string, today: string): FrostNight[] {
  const out: FrostNight[] = [];
  for (const date of [...new Set(e.times.map(day))]) {
    if (date <= today) continue;
    const from = `${prevDate(date)}T18:00`;
    const to = `${date}T08:00`;
    const idx = e.times.flatMap((t, i) => (t >= from && t <= to ? [i] : []));
    const mins = e.members.flatMap((m) => {
      const v = idx.map((i) => m[i]).filter((x): x is number => x !== null && x !== undefined);
      return v.length ? [Math.min(...v)] : [];
    });
    if (!mins.length) continue;
    const below = mins.filter((v) => v <= ENSEMBLE_FROST_C).length;
    const soil = hours.filter((h) => h.time >= from && h.time <= to && h.soil0C !== null).map((h) => h.soil0C as number);
    out.push({
      date,
      members: mins.length,
      below,
      share: below / mins.length,
      soilFrost: soil.length > 0 && Math.min(...soil) <= 0,
      sensitive: (FROST_SENSITIVE_MONTHS[cropId] ?? []).includes(Number(date.slice(5, 7))),
    });
  }
  return out;
}

export interface GddResult { base: number; season: number; next16: number; inSeason: boolean; seasonYear: number }

/** Daily max(0, (min(Tmax, cap) + Tmin) / 2 - base); the cap applies to the vine only. Season = 1 April to 31 October.
 *  Archive days before today, then forecast days after the last complete archive day; today and later go to next16.
 *  null for a crop without a base, or in season when the archive came back empty (unknown, never 0). */
export function gdd(season: SeasonDay[], forecast: AgroDay[], cropId: string, today: string): GddResult | null {
  const base = GDD_BASE_C[cropId];
  if (base === undefined) return null;
  const cap = cropId === "vinova_loza" ? GDD_VINE_TMAX_CAP_C : Infinity;
  const one = (min: number | null, max: number | null) => (min === null || max === null ? 0 : Math.max(0, (Math.min(max, cap) + min) / 2 - base));
  const year = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  const inSeason = m >= 4 && m <= 10;
  const seasonYear = m < 4 ? year - 1 : year;
  const a = `${seasonYear}-04-01`;
  const z = `${seasonYear}-10-31`;
  if (inSeason && !season.length) return null;
  const arch = season.filter((d) => d.date >= a && d.date <= z && (!inSeason || d.date < today));
  const lastArch = arch.filter((d) => d.minC !== null && d.maxC !== null).at(-1)?.date ?? "";
  let total = arch.reduce((s, d) => s + one(d.minC, d.maxC), 0);
  let next16 = 0;
  if (inSeason) {
    total += forecast.filter((d) => d.date > lastArch && d.date >= a && d.date < today).reduce((s, d) => s + one(d.minC, d.maxC), 0);
    next16 = forecast.filter((d) => d.date >= today && d.date <= z).reduce((s, d) => s + one(d.minC, d.maxC), 0);
  }
  return { base, season: round(total), next16: round(next16), inSeason, seasonYear };
}

export interface HeatDay { date: string; maxC: number; dryAir: boolean }

/** Forecast days only (today and later), the same horizon as the parcel alerts. */
export function heatDays(days: AgroDay[], hours: Hour[]): HeatDay[] {
  const dry = new Set(hours.filter((h) => h.vpdKpa !== null && h.vpdKpa >= DRY_AIR_VPD_KPA).map((h) => day(h.time)));
  return days.filter((d) => !d.past && d.maxC >= HEAT_C).map((d) => ({ date: d.date, maxC: d.maxC, dryAir: dry.has(d.date) }));
}

/** Daily light integral in mol/m2/d from shortwave MJ/m2/d. */
export const dli = (radiationMJ: number): number => round(radiationMJ * PAR_SHARE * PAR_MOL_PER_MJ);

export interface SoilDay { date: string; t0C: number | null; t6C: number | null; moisture: number | null }

/** Daily means of the non-null hours; a day with nothing is left out. */
export function soilSummary(hours: Hour[]): SoilDay[] {
  const dates = [...new Set(hours.map((h) => day(h.time)))];
  const avg = (rows: Hour[], k: "soil0C" | "soil6C" | "soilM0_1", d: number) => {
    const m = mean(rows.map((h) => h[k]).filter((v): v is number => v !== null));
    return m === null ? null : round(m, d);
  };
  return dates.flatMap((date) => {
    const rows = hours.filter((h) => day(h.time) === date);
    const s = { date, t0C: avg(rows, "soil0C", 1), t6C: avg(rows, "soil6C", 1), moisture: avg(rows, "soilM0_1", 2) };
    return s.t0C === null && s.t6C === null && s.moisture === null ? [] : [s];
  });
}
