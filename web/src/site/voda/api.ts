// Free keyless web APIs used on the Voda page. Every call: short timeout, cached in localStorage, never throws, never blocks the
// page. When a call fails the page keeps working from our own files and says so in one calm line.
//   Open-Meteo Marine       sea surface temperature and wave height off the coastal municipalities   (https://open-meteo.com, CC BY 4.0)
//   Open-Meteo Forecast     precipitation of the last days, as context for turbidity changes
//   Open-Meteo Archive      precipitation total of a chosen past month, same purpose
//   Overpass API            live named water bodies of OpenStreetMap inside a municipality box        (ODbL)
//   Photon (Komoot)         place search                                                              (OSM data, ODbL)
// All of them are model or volunteer data, not laboratory measurements. Base addresses can be swapped with VITE_* variables.

import { marineNow, type MarineHourly, type MarineNow } from "../../analysis/watermarine";

const env = import.meta.env as Record<string, string | undefined>;
const URLS = {
  marine: env.VITE_OPENMETEO_MARINE_URL ?? "https://marine-api.open-meteo.com/v1/marine",
  forecast: env.VITE_OPENMETEO_URL ?? "https://api.open-meteo.com/v1/forecast",
  archive: env.VITE_OPENMETEO_ARCHIVE_URL ?? "https://archive-api.open-meteo.com/v1/archive",
  overpass: env.VITE_OVERPASS_URL ?? "https://overpass-api.de/api/interpreter",
  overpassMirror: "https://overpass.kumi.systems/api/interpreter",
  photon: env.VITE_PHOTON_URL ?? "https://photon.komoot.io/api/",
};

export type ApiResult<T> = { ok: true; data: T; cached: boolean } | { ok: false; why: string };

const MIN = 60_000;
async function cachedJson<T>(url: string, ttl: number, timeoutMs = 9000): Promise<ApiResult<T>> {
  const key = "voda:api:" + url;
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const c = JSON.parse(raw) as { t: number; d: T };
      if (Date.now() - c.t < ttl) return { ok: true, data: c.d, cached: true };
    }
  } catch { /* storage blocked: go to the network */ }
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctl.signal });
    if (!res.ok) return { ok: false, why: `odgovor ${res.status}` };
    const data = (await res.json()) as T;
    try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), d: data })); } catch { /* quota or blocked */ }
    return { ok: true, data, cached: false };
  } catch (e) {
    return { ok: false, why: (e as Error).name === "AbortError" ? "isteklo vrijeme" : "nema veze" };
  } finally {
    clearTimeout(timer);
  }
}
const qs = (o: Record<string, string | number>) => Object.entries(o).map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join("&");

/** A point in the open water in front of each coastal municipality (the model grid is about 5 km, so it is the nearest sea cell). */
export const SEA_POINTS: Record<string, [number, number]> = {
  m_herceg_novi: [18.45, 42.38], m_kotor: [18.71, 42.45], m_tivat: [18.67, 42.41], m_budva: [18.80, 42.25], m_bar: [19.00, 42.06], m_ulcinj: [19.12, 41.88],
};

export interface Marine { sst: number | null; waveMax: number | null; days: number; from: string; to: string }
/** Sea surface temperature (mean of the last 7 days) and the highest wave, Open-Meteo Marine. */
export async function seaNow(lon: number, lat: number): Promise<ApiResult<Marine>> {
  const r = await cachedJson<{ daily?: { time: string[]; wave_height_max?: (number | null)[] }; hourly?: { sea_surface_temperature?: (number | null)[] } }>(
    `${URLS.marine}?${qs({ latitude: lat, longitude: lon, hourly: "sea_surface_temperature", daily: "wave_height_max", past_days: 7, forecast_days: 1, timezone: "auto" })}`, 30 * MIN);
  if (!r.ok) return r;
  const t = (r.data.hourly?.sea_surface_temperature ?? []).filter((v): v is number => typeof v === "number");
  const w = (r.data.daily?.wave_height_max ?? []).filter((v): v is number => typeof v === "number");
  const time = r.data.daily?.time ?? [];
  if (!t.length && !w.length) return { ok: false, why: "nema podataka za ovu tačku" };
  return { ok: true, cached: r.cached, data: { sst: t.length ? t.reduce((a, b) => a + b, 0) / t.length : null, waveMax: w.length ? Math.max(...w) : null, days: time.length, from: time[0] ?? "", to: time[time.length - 1] ?? "" } };
}

/** Sea surface temperature and wave height of the current hour at a beach (nearest model cell, about 5 km), Open-Meteo Marine. */
export async function seaToday(lon: number, lat: number): Promise<ApiResult<MarineNow>> {
  const r = await cachedJson<{ utc_offset_seconds?: number; hourly?: MarineHourly }>(
    `${URLS.marine}?${qs({ latitude: lat.toFixed(3), longitude: lon.toFixed(3), hourly: "sea_surface_temperature,wave_height", forecast_days: 1, timezone: "auto" })}`, 30 * MIN);
  if (!r.ok) return r;
  const local = new Date(Date.now() + (r.data.utc_offset_seconds ?? 3600) * 1000).toISOString().slice(0, 16);
  const m = r.data.hourly ? marineNow(r.data.hourly, local) : null;
  return m ? { ok: true, cached: r.cached, data: m } : { ok: false, why: "nema podataka za ovu tačku" };
}

export interface Rain { mm: number; days: number; from: string; to: string }
/** Precipitation of the last 14 days (Open-Meteo Forecast with past_days), the sum in mm. */
export async function rainRecent(lon: number, lat: number): Promise<ApiResult<Rain>> {
  const r = await cachedJson<{ daily?: { time: string[]; precipitation_sum: (number | null)[] } }>(
    `${URLS.forecast}?${qs({ latitude: lat, longitude: lon, daily: "precipitation_sum", past_days: 14, forecast_days: 1, timezone: "auto" })}`, 30 * MIN);
  if (!r.ok) return r;
  const d = r.data.daily;
  if (!d || !d.time.length) return { ok: false, why: "nema podataka" };
  const past = d.time.length > 14 ? d.time.length - 1 : d.time.length; // drop today, it is not finished
  const vals = d.precipitation_sum.slice(0, past).filter((v): v is number => typeof v === "number");
  return { ok: true, cached: r.cached, data: { mm: vals.reduce((a, b) => a + b, 0), days: vals.length, from: d.time[0], to: d.time[past - 1] } };
}

/** Precipitation total of one past month (Open-Meteo Archive; the last few days are not there yet, so the current month is skipped). */
export async function rainMonth(lon: number, lat: number, month: string): Promise<ApiResult<Rain>> {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const start = `${month}-01`, end = `${month}-${String(last).padStart(2, "0")}`;
  if (Date.parse(end) > Date.now() - 6 * 86400_000) return { ok: false, why: "mjesec još nije završen" };
  const r = await cachedJson<{ daily?: { time: string[]; precipitation_sum: (number | null)[] } }>(
    `${URLS.archive}?${qs({ latitude: lat, longitude: lon, start_date: start, end_date: end, daily: "precipitation_sum", timezone: "auto" })}`, 24 * 60 * MIN);
  if (!r.ok) return r;
  const d = r.data.daily;
  const vals = (d?.precipitation_sum ?? []).filter((v): v is number => typeof v === "number");
  if (!d || !vals.length) return { ok: false, why: "nema podataka" };
  return { ok: true, cached: r.cached, data: { mm: vals.reduce((a, b) => a + b, 0), days: vals.length, from: d.time[0], to: d.time[d.time.length - 1] } };
}

export interface OsmWater { name: string; kind: string; lon: number; lat: number }
/** Named water areas of OpenStreetMap inside a box [west, south, east, north], straight from Overpass. */
export async function namedWater(bb: [number, number, number, number]): Promise<ApiResult<OsmWater[]>> {
  const box = `${bb[1]},${bb[0]},${bb[3]},${bb[2]}`;
  const q = `[out:json][timeout:20];(way["natural"="water"]["name"](${box});relation["natural"="water"]["name"](${box});way["landuse"="reservoir"]["name"](${box}););out tags center 120;`;
  type Ov = { elements: Array<{ tags?: Record<string, string>; center?: { lat: number; lon: number } }> };
  let r = await cachedJson<Ov>(`${URLS.overpass}?${qs({ data: q })}`, 24 * 60 * MIN, 15000);
  if (!r.ok) r = await cachedJson<Ov>(`${URLS.overpassMirror}?${qs({ data: q })}`, 24 * 60 * MIN, 15000);
  if (!r.ok) return r;
  const seen = new Set<string>();
  const out: OsmWater[] = [];
  for (const e of r.data.elements) {
    const name = e.tags?.name;
    if (!name || !e.center || seen.has(name)) continue;
    seen.add(name);
    const w = e.tags?.water;
    out.push({ name, kind: e.tags?.landuse === "reservoir" || w === "reservoir" ? "akumulacija" : w === "pond" ? "bara" : w === "river" ? "rijeka" : "jezero", lon: e.center.lon, lat: e.center.lat });
  }
  out.sort((a, b) => a.name.localeCompare(b.name, "bs"));
  return { ok: true, cached: r.cached, data: out };
}

export interface Place { name: string; detail: string; lon: number; lat: number }
/** Place search inside Montenegro (Photon). */
export async function searchPlace(q: string): Promise<ApiResult<Place[]>> {
  const r = await cachedJson<{ features: Array<{ properties: Record<string, string>; geometry: { coordinates: [number, number] } }> }>(
    `${URLS.photon}?${qs({ q, limit: 6, bbox: "18.4,41.8,20.4,43.6" })}`, 10 * MIN, 7000);
  if (!r.ok) return r;
  const out = r.data.features.map((f) => {
    const p = f.properties;
    return { name: p.name ?? p.street ?? q, detail: [p.city ?? p.county, p.state, p.type].filter(Boolean).join(", "), lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] };
  });
  return { ok: true, cached: r.cached, data: out };
}
