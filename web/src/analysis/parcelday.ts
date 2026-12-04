// One parcel's day model for Moja parcela: forecast, warnings, irrigation, frost nights and GDD in one object. No text here.
import type { Irrigation } from "../data/parcels";
import type { AgroDay } from "../map/api";
import type { ParcelFeed } from "../map/parcel-feed";
import { frostProbability, gdd, soilSummary, type FrostNight, type GddResult, type SoilDay } from "./agroforecast";
import { irrigationAdvice, type IrrigationStatus } from "./waterbalance";
import { buildWarnings, type WarningSet } from "./warnings";

const DAYS_AHEAD = 7;

/**
 * Is today a day for field work? One rule set for the site and the mails. Project values, privremeno, čeka potvrdu agronoma.
 * Not a work day: minimum below 0 °C, maximum below 5 °C, maximum above 32 °C, or 2 mm of rain or more.
 * soft: a dry, warm day after a rainy yesterday (2 to 20 mm), the soil is soft and good to work; above 20 mm it is mud.
 */
export const WORK = { minC: 0, coldMaxC: 5, hotC: 32, rainMm: 2, softMaxRainMm: 20, softWarmC: 10 } as const;
export type WorkDay = "unknown" | "hot" | "frost" | "cold" | "rain" | "soft" | "good";
export function workDay(today: AgroDay | undefined, yesterday?: AgroDay): WorkDay {
  if (!today) return "unknown";
  const rain = today.rainMm ?? 0;
  const before = yesterday?.rainMm ?? 0;
  if (today.maxC > WORK.hotC) return "hot";
  if (today.minC < WORK.minC) return "frost";
  if (today.maxC < WORK.coldMaxC) return "cold";
  if (rain >= WORK.rainMm) return "rain";
  if (before >= WORK.rainMm && before < WORK.softMaxRainMm && today.maxC >= WORK.softWarmC) return "soft";
  return "good";
}
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

export interface ParcelDay {
  today: string;
  cropId: string;
  days7: AgroDay[];
  /** Yesterday's observed day, for the soft-soil rule; absent when the feed has no past days. */
  yesterday?: AgroDay;
  warnings: WarningSet;
  irrigation: IrrigationStatus;
  frostNights: FrostNight[];
  ensembleMembers: number;
  gdd: GddResult | null;
  /** Soil of the first forecast day, for the "Više" block; absent when the hourly soil columns are empty. */
  soil?: SoilDay;
}

/** null only without a forecast. Missing ensemble or season degrade to no frost nights, unknown irrigation and no GDD. */
export function parcelDay(feed: ParcelFeed, cropId: string, irrigations: Irrigation[]): ParcelDay | null {
  const f = feed.forecast;
  if (!f) return null;
  const days7 = f.days.filter((d) => !d.past).slice(0, DAYS_AHEAD);
  const last = days7.at(-1)?.date ?? f.today;
  const frostNights = feed.ensemble ? frostProbability(feed.ensemble, f.hours, cropId, f.today).filter((n) => n.date <= last) : [];
  return {
    today: f.today,
    cropId,
    days7,
    yesterday: f.days.find((d) => d.date === addDays(f.today, -1)),
    warnings: buildWarnings(cropId, f),
    irrigation: irrigationAdvice(cropId, f.today, feed.season ?? [], f.days, undefined, irrigations),
    frostNights,
    ensembleMembers: feed.ensemble ? Math.max(0, ...frostNights.map((n) => n.members)) : 0,
    gdd: feed.season ? gdd(feed.season, f.days, cropId, f.today) : null,
    soil: soilSummary(f.hours).find((s) => s.date === f.today),
  };
}
