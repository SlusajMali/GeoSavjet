// One parcel's day model for Moja parcela: forecast, warnings, irrigation, frost nights and GDD in one object. No text here.
import type { Irrigation } from "../data/parcels";
import type { AgroDay } from "../map/api";
import type { ParcelFeed } from "../map/parcel-feed";
import { frostProbability, gdd, soilSummary, type FrostNight, type GddResult, type SoilDay } from "./agroforecast";
import { irrigationAdvice, type IrrigationStatus } from "./waterbalance";
import { buildWarnings, type WarningSet } from "./warnings";

const DAYS_AHEAD = 7;

export interface ParcelDay {
  today: string;
  cropId: string;
  days7: AgroDay[];
  warnings: WarningSet;
  irrigation: IrrigationStatus;
  frostNights: FrostNight[];
  ensembleMembers: number;
  gdd: GddResult | null;
  /** Soil of the first forecast day, for the "Više" block; null when the hourly soil columns are empty. */
  soil: SoilDay | null;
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
    warnings: buildWarnings(cropId, f),
    irrigation: irrigationAdvice(cropId, f.today, feed.season ?? [], f.days, undefined, irrigations),
    frostNights,
    ensembleMembers: feed.ensemble ? Math.max(0, ...frostNights.map((n) => n.members)) : 0,
    gdd: feed.season ? gdd(feed.season, f.days, cropId, f.today) : null,
    soil: soilSummary(f.hours).find((s) => s.date === f.today) ?? null,
  };
}
