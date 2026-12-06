// Numbers behind the advice panel of the result screen: share of suitable land, main risk of the week, water balance of the week. No text.
import type { Zone } from "../data/suitability";
import type { ParcelDay } from "./parcelday";
import { FROST_NIGHT_SHARE } from "./agro-params";
import { frostKeyOf, type CropConfig } from "./advice";
import { NODATA } from "./grid";

/** Percent (0..100, whole number) of the scored cells that reach `good`; null when nothing is scored. Cells without data (sea, built land, outside) do not count. */
export function suitableShare(scores: Uint8Array, good: number): number | null {
  let scored = 0;
  let ok = 0;
  for (const s of scores) {
    if (s === NODATA) continue;
    scored++;
    if (s >= good) ok++;
  }
  return scored ? Math.round((ok / scored) * 100) : null;
}

export type WeekRisk =
  | { kind: "frost" | "heat"; date: string; extremeC: number | null }
  | { kind: "frostNight"; date: string; share: number }
  | { kind: "none" };

/** The one risk to name this week: a frost warning, else an ensemble frost night from "umjereno", else a heat warning. Disease risks stay in Moja parcela. */
export function weekRisk(d: ParcelDay): WeekRisk {
  const first = (kind: "frost" | "heat") => {
    const w = d.warnings.warnings.find((x) => x.kind === kind && x.dates.some((t) => t >= d.today));
    return w ? ({ kind, date: w.dates.find((t) => t >= d.today) as string, extremeC: w.extremeC ?? null } as const) : null;
  };
  const frost = first("frost");
  if (frost) return frost;
  const night = d.frostNights.filter((n) => n.share >= FROST_NIGHT_SHARE.umjereno).reduce<ParcelDay["frostNights"][number] | undefined>((a, n) => (!a || n.share > a.share ? n : a), undefined);
  if (night) return { kind: "frostNight", date: night.date, share: night.share };
  return first("heat") ?? { kind: "none" };
}

/** Rain and ET0 summed over the days that have both values; null when no day has them. `dry` = more evaporation than rain in the growing season (offseason never counts as dry). */
export function weekWater(d: ParcelDay): { rainMm: number; et0Mm: number; dry: boolean } | null {
  const ok = d.days7.filter((x) => x.rainMm !== null && x.et0Mm !== null);
  if (!ok.length) return null;
  const rainMm = ok.reduce((s, x) => s + (x.rainMm as number), 0);
  const et0Mm = ok.reduce((s, x) => s + (x.et0Mm as number), 0);
  return { rainMm, et0Mm, dry: rainMm < et0Mm && d.irrigation.kind !== "offseason" };
}

/** Whole years out of ten with late frost in this zone (zone mean of the % of years); null when the zone or the figure is missing.
 * Model v2: late_frost_pct (the crop's own bloom window, moved by elevation), key null. */
export function frostYearsOfTen(zone: Zone | null, crop: CropConfig): { key: string | null; years: number } | null {
  const v2 = zone?.values?.late_frost_pct;
  if (zone?.class !== undefined) return typeof v2 === "number" ? { key: null, years: Math.round(v2 / 10) } : null;
  const key = frostKeyOf(crop);
  const pct = key ? zone?.values?.[`${key}_pct`] : undefined;
  return key && typeof pct === "number" ? { key, years: Math.round(pct / 10) } : null;
}
