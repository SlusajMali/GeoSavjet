// Free keyless web APIs used by the agriculture page (Vasilije, 2026-11-02: "APIs can be used wherever something can be improved").
// Open-Meteo (weather, frost days, soil, elevation) and Photon (place search, OpenStreetMap data). All calls are cached, time out
// after a few seconds and resolve to null on failure, so the page never waits for them and falls back to our own files.
// The suitability score never depends on these: they only add live context next to it.

const env = (import.meta as { env?: Record<string, string | undefined> }).env;
export const OPEN_METEO_URL = env?.VITE_OPEN_METEO_URL || "https://api.open-meteo.com/v1/forecast";
export const PHOTON_URL = env?.VITE_PHOTON_URL || "https://photon.komoot.io/api/";

type Fetch = typeof fetch;
const TTL_MS = 30 * 60_000;
const memory = new Map<string, { at: number; value: unknown }>();

function cached<T>(key: string): T | undefined {
  const hit = memory.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value as T;
  try {
    const raw = sessionStorage.getItem(`api:${key}`);
    if (raw) {
      const { at, value } = JSON.parse(raw) as { at: number; value: T };
      if (Date.now() - at < TTL_MS) {
        memory.set(key, { at, value });
        return value;
      }
    }
  } catch {
    /* storage can be blocked: the memory cache is enough */
  }
  return undefined;
}

function remember(key: string, value: unknown) {
  const at = Date.now();
  memory.set(key, { at, value });
  try {
    sessionStorage.setItem(`api:${key}`, JSON.stringify({ at, value }));
  } catch {
    /* ignore */
  }
}

async function getJson(url: string, doFetch: Fetch, ms = 6000): Promise<unknown | null> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const res = await doFetch(url, { signal: ctl.signal });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

export interface Outlook {
  source: "Open-Meteo";
  elevationM: number | null;
  nowC: number | null;
  soilC: number | null;
  /** volumetric soil moisture 3 to 9 cm, m3/m3 */
  soilMoisture: number | null;
  days: { date: string; minC: number; maxC: number; rainMm: number }[];
  /** days of the forecast with a minimum of 0 C or lower */
  frostDays: number;
}

/** Shape the Open-Meteo answer. Pure, so it is tested without a network. */
export function parseOutlook(json: unknown): Outlook | null {
  const j = json as {
    elevation?: number;
    current?: { temperature_2m?: number };
    hourly?: { soil_temperature_6cm?: (number | null)[]; soil_moisture_3_9cm?: (number | null)[] };
    daily?: { time?: string[]; temperature_2m_min?: (number | null)[]; temperature_2m_max?: (number | null)[]; precipitation_sum?: (number | null)[] };
  } | null;
  if (!j?.daily?.time?.length) return null;
  const d = j.daily;
  const days = d.time!
    .map((date, i) => ({
      date,
      minC: d.temperature_2m_min?.[i] ?? NaN,
      maxC: d.temperature_2m_max?.[i] ?? NaN,
      rainMm: d.precipitation_sum?.[i] ?? 0,
    }))
    .filter((x) => Number.isFinite(x.minC) && Number.isFinite(x.maxC));
  if (!days.length) return null;
  const first = (a?: (number | null)[]) => (a && a[0] !== undefined && a[0] !== null ? a[0] : null);
  return {
    source: "Open-Meteo",
    elevationM: typeof j.elevation === "number" ? Math.round(j.elevation) : null,
    nowC: j.current?.temperature_2m ?? null,
    soilC: first(j.hourly?.soil_temperature_6cm),
    soilMoisture: first(j.hourly?.soil_moisture_3_9cm),
    days,
    frostDays: days.filter((x) => x.minC <= 0).length,
  };
}

/** Weather today and the next days for a point. null when the service does not answer. */
export async function fetchOutlook(lon: number, lat: number, doFetch: Fetch = (...a) => fetch(...a)): Promise<Outlook | null> {
  const key = `om:${lat.toFixed(2)},${lon.toFixed(2)}`;
  const hit = cached<Outlook>(key);
  if (hit) return hit;
  const q = new URLSearchParams({
    latitude: lat.toFixed(4),
    longitude: lon.toFixed(4),
    timezone: "Europe/Podgorica",
    forecast_days: "7",
    forecast_hours: "1",
    current: "temperature_2m",
    hourly: "soil_temperature_6cm,soil_moisture_3_9cm",
    daily: "temperature_2m_min,temperature_2m_max,precipitation_sum",
  });
  const out = parseOutlook(await getJson(`${OPEN_METEO_URL}?${q}`, doFetch));
  if (out) remember(key, out);
  return out;
}

export interface Place {
  name: string;
  detail: string;
  lon: number;
  lat: number;
}

/** Shape the Photon (GeoJSON) answer. Pure. */
export function parsePlaces(json: unknown): Place[] {
  const feats = (json as { features?: { geometry?: { coordinates?: number[] }; properties?: Record<string, string | undefined> }[] } | null)?.features ?? [];
  const out: Place[] = [];
  const seen = new Set<string>();
  for (const f of feats) {
    const c = f.geometry?.coordinates;
    const p = f.properties ?? {};
    if (!c || c.length < 2 || !p.name) continue;
    const detail = [p.street, p.district, p.city ?? p.county ?? p.state]
      .filter((x, i, a) => x && x !== p.name && a.indexOf(x) === i)
      .join(", ");
    const key = `${p.name}|${detail}`;
    if (seen.has(key)) continue; // Photon often returns the same place twice (node and relation)
    seen.add(key);
    out.push({ name: p.name, detail, lon: c[0], lat: c[1] });
  }
  return out;
}

/** Search a place or village inside a box [west, south, east, north]. Empty list when nothing is found, null when the service is down. */
export async function searchPlaces(text: string, bbox: [number, number, number, number], doFetch: Fetch = (...a) => fetch(...a)): Promise<Place[] | null> {
  const t = text.trim();
  if (t.length < 2) return [];
  const key = `ph:${t.toLowerCase()}:${bbox.map((n) => n.toFixed(2)).join(",")}`;
  const hit = cached<Place[]>(key);
  if (hit) return hit;
  const q = new URLSearchParams({ q: t, limit: "8", bbox: bbox.join(",") });
  const json = await getJson(`${PHOTON_URL}?${q}`, doFetch);
  if (json === null) return null;
  const places = parsePlaces(json);
  remember(key, places);
  return places;
}
