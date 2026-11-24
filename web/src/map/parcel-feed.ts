// One load for the Moja parcela section: elevation first (the others need it), then forecast, ensemble and season archive. Never throws.
import { fetchAgroForecast, fetchElevation, fetchEnsembleTmin, fetchSeasonDaily, type AgroForecast, type EnsembleTmin, type SeasonDay } from "./api";

export interface ParcelFeed { today: string; elevationM: number | null; forecast: AgroForecast | null; ensemble: EnsembleTmin | null; season: SeasonDay[] | null }
export interface FeedDeps { elevation: typeof fetchElevation; forecast: typeof fetchAgroForecast; ensemble: typeof fetchEnsembleTmin; season: typeof fetchSeasonDaily; now: () => Date }

/** The parcel's local date (YYYY-MM-DD), never UTC: a tap at 00:30 local must not count as future or yesterday. */
export const todayInPodgorica = (now: Date = new Date()): string => now.toLocaleDateString("sv-SE", { timeZone: "Europe/Podgorica" });

const settled = async <T>(p: () => Promise<T>): Promise<T | null> => {
  try { return await p(); } catch { return null; }
};

export async function loadParcelFeed(p: { lon: number; lat: number }, deps: Partial<FeedDeps> = {}): Promise<ParcelFeed> {
  const d: FeedDeps = { elevation: fetchElevation, forecast: fetchAgroForecast, ensemble: fetchEnsembleTmin, season: fetchSeasonDaily, now: () => new Date(), ...deps };
  const today = todayInPodgorica(d.now());
  const elevationM = await settled(() => d.elevation(p.lon, p.lat));
  const from = `${today.slice(0, 4)}-03-01`;
  const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 864e5).toISOString().slice(0, 10);
  const [forecast, ensemble, season] = await Promise.all([
    settled(() => d.forecast(p.lon, p.lat, elevationM)),
    settled(() => d.ensemble(p.lon, p.lat, elevationM)),
    today <= from ? [] : settled(() => d.season(p.lon, p.lat, from, yesterday)),
  ]);
  return { today, elevationM, forecast, ensemble, season };
}
