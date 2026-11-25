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

function cached<T>(key: string, ttl = TTL_MS): T | undefined {
  const hit = memory.get(key);
  if (hit && Date.now() - hit.at < ttl) return hit.value as T;
  try {
    const raw = sessionStorage.getItem(`api:${key}`);
    if (raw) {
      const { at, value } = JSON.parse(raw) as { at: number; value: T };
      if (Date.now() - at < ttl) {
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

// ---- Moja parcela: agro forecast, ensemble, season archive, elevation ----
const OM_HOST = "https://api.open-meteo.com/v1";
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
// about 10 m: a parcel-level key, so a 30-day elevation never comes from a point 1 km away
const pointKey = (lon: number, lat: number, elevationM: number | null) => `${lat.toFixed(4)},${lon.toFixed(4)},${elevationM ?? "-"}`;

export interface Hour { time: string; tC: number | null; rh: number | null; rainMm: number | null; vpdKpa: number | null; soil0C: number | null; soil6C: number | null; soilM0_1: number | null; soilM1_3: number | null }
/** rainMm null = unknown, never 0. */
export interface AgroDay { date: string; minC: number; maxC: number; rainMm: number | null; et0Mm: number | null; sunshineS: number | null; radiationMJ: number | null; past: boolean }
export interface AgroForecast { source: "Open-Meteo"; elevationM: number | null; today: string; hours: Hour[]; days: AgroDay[] }
export interface EnsembleTmin { model: "ecmwf_ifs025"; times: string[]; members: (number | null)[][] }
export interface SeasonDay { date: string; minC: number | null; maxC: number | null; rainMm: number | null; et0Mm: number | null }

type Cols = Record<string, unknown[] | undefined>;
const col = (c: Cols | undefined, k: string, i: number) => num(c?.[k]?.[i]);

/** The /v1/elevation answer is {elevation: [m]}. */
export function parseElevation(json: unknown): number | null {
  const e = (json as { elevation?: unknown } | null)?.elevation;
  return num(Array.isArray(e) ? e[0] : e);
}

/** Hourly and daily agro series. Null holes stay null (never NaN). today = local "YYYY-MM-DD"; earlier days are past. */
export function parseAgroForecast(json: unknown, today: string): AgroForecast | null {
  const j = json as { elevation?: unknown; hourly?: Cols & { time?: string[] }; daily?: Cols & { time?: string[] } } | null;
  const dt = j?.daily?.time;
  if (!j || !dt?.length) return null;
  const d = j.daily!;
  const days = dt
    .map((date, i): AgroDay | null => {
      const minC = col(d, "temperature_2m_min", i);
      const maxC = col(d, "temperature_2m_max", i);
      if (minC === null || maxC === null) return null;
      return {
        date,
        minC,
        maxC,
        rainMm: col(d, "precipitation_sum", i),
        et0Mm: col(d, "et0_fao_evapotranspiration", i),
        sunshineS: col(d, "sunshine_duration", i),
        radiationMJ: col(d, "shortwave_radiation_sum", i),
        past: date < today,
      };
    })
    .filter((x): x is AgroDay => x !== null);
  if (!days.length) return null;
  const h = j.hourly;
  const hours: Hour[] = (h?.time ?? []).map((time, i) => ({
    time,
    tC: col(h, "temperature_2m", i),
    rh: col(h, "relative_humidity_2m", i),
    rainMm: col(h, "precipitation", i),
    vpdKpa: col(h, "vapour_pressure_deficit", i),
    soil0C: col(h, "soil_temperature_0cm", i),
    soil6C: col(h, "soil_temperature_6cm", i),
    soilM0_1: col(h, "soil_moisture_0_to_1cm", i),
    soilM1_3: col(h, "soil_moisture_1_to_3cm", i),
  }));
  const el = num(j.elevation);
  return { source: "Open-Meteo", elevationM: el === null ? null : Math.round(el), today, hours, days };
}

/** members[0] is the control run, then member01..member50. */
export function parseEnsemble(json: unknown): EnsembleTmin | null {
  const h = (json as { hourly?: Cols & { time?: string[] } } | null)?.hourly;
  if (!h?.time?.length) return null;
  const keys = Object.keys(h).filter((k) => /^temperature_2m(_member\d+)?$/.test(k)).sort();
  const members = keys.map((k) => (h[k] ?? []).map(num));
  return members.length ? { model: "ecmwf_ifs025", times: h.time, members } : null;
}

export function parseSeasonDaily(json: unknown): SeasonDay[] | null {
  const d = (json as { daily?: Cols & { time?: string[] } } | null)?.daily;
  if (!d?.time?.length) return null;
  return d.time.map((date, i) => ({ date, minC: col(d, "temperature_2m_min", i), maxC: col(d, "temperature_2m_max", i), rainMm: col(d, "precipitation_sum", i), et0Mm: col(d, "et0_fao_evapotranspiration", i) }));
}

const pointQuery = (lon: number, lat: number, elevationM: number | null) => {
  const q = new URLSearchParams({ latitude: lat.toFixed(4), longitude: lon.toFixed(4), timezone: "Europe/Podgorica" });
  if (elevationM !== null) q.set("elevation", String(elevationM));
  return q;
};
const defaultFetch: Fetch = (...a) => fetch(...a);

export async function fetchElevation(lon: number, lat: number, doFetch: Fetch = defaultFetch): Promise<number | null> {
  const key = `elev:${pointKey(lon, lat, null)}`;
  const hit = cached<number>(key, 30 * 24 * 3600_000);
  if (hit !== undefined) return hit;
  const q = new URLSearchParams({ latitude: lat.toFixed(4), longitude: lon.toFixed(4) });
  const out = parseElevation(await getJson(`${OM_HOST}/elevation?${q}`, doFetch));
  if (out !== null) remember(key, out);
  return out;
}

export async function fetchAgroForecast(lon: number, lat: number, elevationM: number | null, doFetch: Fetch = defaultFetch): Promise<AgroForecast | null> {
  const key = `agro:${pointKey(lon, lat, elevationM)}`;
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Podgorica" });
  const hit = cached<AgroForecast>(key, 60 * 60_000);
  if (hit && hit.today === today) return hit; // a forecast cached before midnight describes yesterday
  const q = pointQuery(lon, lat, elevationM);
  q.set("forecast_days", "16");
  q.set("past_days", "7");
  q.set("hourly", "temperature_2m,relative_humidity_2m,precipitation,dew_point_2m,vapour_pressure_deficit,et0_fao_evapotranspiration,shortwave_radiation,sunshine_duration,soil_temperature_0cm,soil_temperature_6cm,soil_moisture_0_to_1cm,soil_moisture_1_to_3cm");
  q.set("daily", "temperature_2m_min,temperature_2m_max,precipitation_sum,et0_fao_evapotranspiration,sunshine_duration,shortwave_radiation_sum");
  const out = parseAgroForecast(await getJson(`${OPEN_METEO_URL}?${q}`, doFetch, 10_000), today);
  if (out) remember(key, out);
  return out;
}

export async function fetchEnsembleTmin(lon: number, lat: number, elevationM: number | null, doFetch: Fetch = defaultFetch): Promise<EnsembleTmin | null> {
  const key = `ens:${pointKey(lon, lat, elevationM)}`;
  const hit = cached<EnsembleTmin>(key, 60 * 60_000);
  if (hit) return hit;
  const q = pointQuery(lon, lat, elevationM);
  q.set("models", "ecmwf_ifs025");
  q.set("forecast_days", "16");
  q.set("hourly", "temperature_2m");
  const out = parseEnsemble(await getJson(`https://ensemble-api.open-meteo.com/v1/ensemble?${q}`, doFetch, 15_000));
  if (out) remember(key, out);
  return out;
}

export async function fetchSeasonDaily(lon: number, lat: number, from: string, to: string, doFetch: Fetch = defaultFetch): Promise<SeasonDay[] | null> {
  const key = `season:${pointKey(lon, lat, null)}:${from}:${to}`;
  const hit = cached<SeasonDay[]>(key, 6 * 3600_000);
  if (hit) return hit;
  const q = pointQuery(lon, lat, null);
  q.set("start_date", from);
  q.set("end_date", to);
  q.set("daily", "temperature_2m_min,temperature_2m_max,precipitation_sum,et0_fao_evapotranspiration");
  const out = parseSeasonDaily(await getJson(`https://archive-api.open-meteo.com/v1/archive?${q}`, doFetch));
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
