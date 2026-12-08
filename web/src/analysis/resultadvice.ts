// Numbers behind the advice panel of the result screen: main risk of the week, water balance of the week. No text.
import type { ParcelDay } from "./parcelday";
import { FROST_NIGHT_SHARE } from "./agro-params";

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

