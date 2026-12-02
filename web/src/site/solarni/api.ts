// Free keyless web APIs used by the Solarni page, all behind this one file so a host or a proxy can be swapped in one place.
//  - PVGIS 5.2 (EU JRC): live yield, monthly energy and best angles for one point. The JRC server sends NO CORS header, so a browser call to it
//    is blocked. The adapter therefore tries, in order: VITE_PVGIS_URL (a proxy the owner runs), "/pvgis" (the dev or host proxy), and the
//    JRC address itself. When none answers, callers get an ApiError and fall back to our own files. No key is involved anywhere.
//  - Open-Meteo: current weather at the point (CORS open).
//  - Photon (Komoot, OpenStreetMap data): place search, limited to Montenegro (CORS open).
// Every response is cached in memory (and in sessionStorage when allowed), every call has a timeout, nothing here throws into the page.

export class ApiError extends Error {
  constructor(
    readonly kind: "cors" | "timeout" | "http" | "parse" | "down",
    message: string,
  ) {
    super(message);
  }
}

const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
const PVGIS_BASES = [env.VITE_PVGIS_URL, "/pvgis", "https://re.jrc.ec.europa.eu/api/v5_2"].filter((b): b is string => !!b);
const METEO = "https://api.open-meteo.com/v1/forecast";
const PHOTON = env.VITE_PHOTON_URL || "https://photon.komoot.io/api/";

const memory = new Map<string, unknown>();
const store = {
  get(key: string): unknown {
    if (memory.has(key)) return memory.get(key);
    try {
      const raw = sessionStorage.getItem("sol:" + key);
      if (raw) {
        const v = JSON.parse(raw);
        memory.set(key, v);
        return v;
      }
    } catch {
      /* storage may be blocked */
    }
    return undefined;
  },
  set(key: string, v: unknown): void {
    memory.set(key, v);
    try {
      sessionStorage.setItem("sol:" + key, JSON.stringify(v));
    } catch {
      /* ignore */
    }
  },
};

async function getJson(url: string, ms = 12000, signal?: AbortSignal): Promise<unknown> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  const stop = () => ctl.abort();
  if (signal?.aborted) ctl.abort();
  else signal?.addEventListener("abort", stop, { once: true });
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { Accept: "application/json" } });
    if (!r.ok) throw new ApiError("http", `${r.status}`);
    const text = await r.text();
    try {
      return JSON.parse(text);
    } catch {
      throw new ApiError("parse", "not json");
    }
  } catch (e) {
    if (e instanceof ApiError) throw e;
    if (ctl.signal.aborted) throw new ApiError("timeout", "timeout");
    throw new ApiError("cors", String(e));
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", stop);
  }
}

// ---- PVGIS ----

export interface PvgisParams {
  /** degrees from horizontal */
  angle: number;
  /** PVGIS convention: 0 south, 90 west, -90 east, 180 north */
  aspect: number;
  /** system losses, percent */
  loss: number;
}

export interface PvgisResult {
  yearKwh: number;
  /** kWh per kWp for each month */
  monthly: number[];
  /** yearly irradiation on the panel plane, kWh per square metre */
  irradiation: number;
  db: string;
  years: string;
  elevation: number;
  params: PvgisParams;
}

export interface PvgisOptimal {
  angle: number;
  aspect: number;
  yearKwh: number;
}

let pvgisDownUntil = 0;
let pvgisBase: string | null = null;
/** PVGIS can take several seconds under load; 12 s cut real answers off on a busy laptop */
const PVGIS_MS = 25000;

/** Forget a failed PVGIS state so the next call really asks again (the "Pokušaj ponovo" button and the one automatic retry). */
export function pvgisRetry(): void {
  pvgisDownUntil = 0;
  pvgisBase = null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function pvgis(path: string, query: string): Promise<Record<string, any>> {
  if (Date.now() < pvgisDownUntil) throw new ApiError("down", "pvgis unreachable, not retrying yet");
  const bases = pvgisBase ? [pvgisBase] : PVGIS_BASES;
  let last: ApiError = new ApiError("down", "no base");
  for (const b of bases) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const j = (await getJson(`${b}/${path}?${query}&outputformat=json`, PVGIS_MS)) as Record<string, any>;
      if (j && j.outputs) {
        pvgisBase = b;
        return j;
      }
      last = new ApiError("parse", "no outputs");
    } catch (e) {
      last = e instanceof ApiError ? e : new ApiError("cors", String(e));
    }
  }
  // none of the bases answered: do not hammer them for a while
  pvgisDownUntil = Date.now() + 5 * 60 * 1000;
  throw last;
}

const key = (lat: number, lon: number) => `${lat.toFixed(3)},${lon.toFixed(3)}`;

export async function pvgisCalc(lat: number, lon: number, p: PvgisParams): Promise<PvgisResult> {
  const ck = `pv:${key(lat, lon)}:${p.angle}:${p.aspect}:${p.loss}`;
  const hit = store.get(ck) as PvgisResult | undefined;
  if (hit) return hit;
  const j = await pvgis("PVcalc", `lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}&peakpower=1&loss=${p.loss}&angle=${p.angle}&aspect=${p.aspect}`);
  const fixed = j.outputs?.totals?.fixed;
  const months = j.outputs?.monthly?.fixed as Array<{ E_m: number }> | undefined;
  if (!fixed || !months) throw new ApiError("parse", "unexpected PVGIS output");
  const res: PvgisResult = {
    yearKwh: Math.round(fixed.E_y),
    monthly: months.map((m) => Math.round(m.E_m * 10) / 10),
    irradiation: Math.round(fixed["H(i)_y"]),
    db: j.inputs?.meteo_data?.radiation_db ?? "PVGIS",
    years: `${j.inputs?.meteo_data?.year_min ?? ""} do ${j.inputs?.meteo_data?.year_max ?? ""}`,
    elevation: Math.round(j.inputs?.location?.elevation ?? 0),
    params: p,
  };
  store.set(ck, res);
  return res;
}

export async function pvgisOptimal(lat: number, lon: number, loss: number): Promise<PvgisOptimal> {
  const ck = `po:${key(lat, lon)}:${loss}`;
  const hit = store.get(ck) as PvgisOptimal | undefined;
  if (hit) return hit;
  const j = await pvgis("PVcalc", `lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}&peakpower=1&loss=${loss}&optimalangles=1`);
  const f = j.outputs?.totals?.fixed;
  const m = j.inputs?.mounting_system?.fixed;
  if (!f || !m) throw new ApiError("parse", "unexpected PVGIS output");
  const res: PvgisOptimal = { angle: Math.round(m.slope.value), aspect: Math.round(m.azimuth.value), yearKwh: Math.round(f.E_y) };
  store.set(ck, res);
  return res;
}

// ---- Open-Meteo ----

export interface Weather {
  tempC: number;
  cloudPct: number;
  /** shortwave radiation right now, W per square metre */
  radiation: number;
  time: string;
  elevation: number;
}

export async function weatherNow(lat: number, lon: number): Promise<Weather> {
  const ck = `wx:${key(lat, lon)}`;
  const hit = store.get(ck) as (Weather & { at: number }) | undefined;
  if (hit && Date.now() - hit.at < 10 * 60 * 1000) return hit;
  const j = (await getJson(`${METEO}?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&current=temperature_2m,cloud_cover,shortwave_radiation&timezone=auto`, 9000)) as Record<string, any>;
  const c = j.current;
  if (!c) throw new ApiError("parse", "no current");
  const res: Weather & { at: number } = { tempC: c.temperature_2m, cloudPct: c.cloud_cover, radiation: c.shortwave_radiation, time: String(c.time), elevation: Math.round(j.elevation ?? 0), at: Date.now() };
  store.set(ck, res);
  return res;
}

// ---- Photon geocoding ----

export interface Place {
  name: string;
  detail: string;
  lat: number;
  lon: number;
}

export async function searchPlace(q: string, signal?: AbortSignal): Promise<Place[]> {
  const query = q.trim();
  if (query.length < 3) return [];
  const ck = `ph:${query.toLowerCase()}`;
  const hit = store.get(ck) as Place[] | undefined;
  if (hit) return hit;
  // bbox: Montenegro, west south east north
  const j = (await getJson(`${PHOTON}?q=${encodeURIComponent(query)}&limit=6&bbox=18.4,41.8,20.4,43.6`, 9000, signal)) as {
    features?: Array<{ properties: Record<string, string>; geometry: { coordinates: [number, number] } }>;
  };
  const out = (j.features ?? [])
    .filter((f) => !f.properties.countrycode || f.properties.countrycode === "ME")
    .map((f): Place => ({
      name: f.properties.name ?? f.properties.street ?? query,
      detail: [f.properties.district, f.properties.city, f.properties.county]
        .filter(Boolean)
        .filter((v, i, a) => a.indexOf(v) === i && v !== f.properties.name)
        .join(", "),
      lon: f.geometry.coordinates[0],
      lat: f.geometry.coordinates[1],
    }));
  store.set(ck, out);
  return out;
}
