// Danger check for many parcels with one Open-Meteo request. Frost and heat limits come from analysis/frost;
// rain and wind limits are project values, "privremeno, čeka potvrdu agronoma" (75 km/h is the start of Beaufort 9).
import { FROST_SENSITIVE_MONTHS, parcelAlerts, type WeatherAlert } from "../analysis/frost";
import { OPEN_METEO_URL } from "../map/api";
import { todayInPodgorica } from "../map/parcel-feed";

export const HEAVY_RAIN_MM = 50;
export const STORM_GUST_KMH = 75;
export const HORIZON_DAYS = 3; // today and the two days after it
export const CHUNK = 50; // points per request

/** Crops without their own months are warned in the months of the crops that have them; the evergreen mandarin and olive all year
 * (olive in winter only below its hardened limit, see WINTER_FROST in analysis/frost). Privremeno. */
const DEFAULT_FROST_MONTHS = [...new Set(Object.values(FROST_SENSITIVE_MONTHS).flat())];
const ALL_YEAR = new Set(["mandarina", "maslina"]);
export const frostMonth = (cropId: string, date: string) =>
  ALL_YEAR.has(cropId) || (FROST_SENSITIVE_MONTHS[cropId] ?? DEFAULT_FROST_MONTHS).includes(Number(date.slice(5, 7)));

export type HazardKind = "frost" | "rain" | "heat" | "wind";
export interface DangerDay { date: string; minC: number | null; maxC: number | null; rainMm: number | null; gustKmh: number | null }
/** alert: frost and heat only, the record analysis/frost made. */
export interface Hazard { kind: HazardKind; dates: string[]; extreme: number; alert?: WeatherAlert }

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** One answer per point, in order. One point gives an object, more points give a list. */
export function parseDanger(json: unknown): DangerDay[][] {
  return (Array.isArray(json) ? json : [json]).map((j) => {
    const d = (j as { daily?: Record<string, unknown[]> } | null)?.daily;
    return ((d?.time ?? []) as string[]).map((date, i) => ({
      date,
      minC: num(d?.temperature_2m_min?.[i]),
      maxC: num(d?.temperature_2m_max?.[i]),
      rainMm: num(d?.precipitation_sum?.[i]),
      gustKmh: num(d?.wind_gusts_10m_max?.[i]),
    }));
  });
}

/** null when the service does not answer: no data is not the same as no danger. */
export async function fetchDanger(points: { lon: number; lat: number }[], doFetch: typeof fetch = (...a) => fetch(...a)): Promise<DangerDay[][] | null> {
  const q = new URLSearchParams({
    latitude: points.map((p) => p.lat.toFixed(4)).join(","),
    longitude: points.map((p) => p.lon.toFixed(4)).join(","),
    timezone: "Europe/Podgorica",
    forecast_days: String(HORIZON_DAYS),
    daily: "temperature_2m_min,temperature_2m_max,precipitation_sum,wind_gusts_10m_max",
  });
  try {
    const r = await doFetch(`${OPEN_METEO_URL}?${q}`, { signal: AbortSignal.timeout(10_000) });
    const out = r.ok ? parseDanger(await r.json()) : [];
    return out.length === points.length && out.every((d) => d.length) ? out : null;
  } catch {
    return null;
  }
}

/** Hazards still ahead: today's frost counts until 08:00, everything else of today until 18:00. */
export function hazards(days: DangerDay[], cropId: string, now: Date): Hazard[] {
  const today = todayInPodgorica(now);
  const hour = Number(now.toLocaleTimeString("sv-SE", { timeZone: "Europe/Podgorica" }).slice(0, 2));
  const ahead = (until: number) => days.filter((d) => d.date > today || (d.date === today && hour < until));
  const temps = (until: number) => ahead(until).flatMap((d) => (d.minC === null || d.maxC === null ? [] : [{ date: d.date, minC: d.minC, maxC: d.maxC }]));
  const out: Hazard[] = [];
  const frost = parcelAlerts(temps(8).filter((d) => frostMonth(cropId, d.date)), cropId).find((a) => a.kind === "frost");
  if (frost) out.push({ kind: "frost", dates: frost.dates, extreme: frost.extremeC, alert: frost });
  const over = (kind: HazardKind, key: "rainMm" | "gustKmh", limit: number) => {
    const hit = ahead(18).filter((d) => (d[key] ?? -1) >= limit);
    if (hit.length) out.push({ kind, dates: hit.map((d) => d.date), extreme: Math.max(...hit.map((d) => d[key] as number)) });
  };
  over("rain", "rainMm", HEAVY_RAIN_MM);
  const heat = parcelAlerts(temps(18), cropId).find((a) => a.kind === "heat");
  if (heat) out.push({ kind: "heat", dates: heat.dates, extreme: heat.extremeC, alert: heat });
  over("wind", "gustKmh", STORM_GUST_KMH);
  return out;
}
