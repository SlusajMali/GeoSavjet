// Every call to an outside web service of the Poslovna lokacija page lives here: one small adapter per service, with a timeout,
// a cache and a calm failure. The page never depends on them: when one fails, our own prepared files keep working.
// Keyless services called straight from the browser: Photon (search), Overpass (live OpenStreetMap places), Valhalla (routes, isochrones).
// Google Places needs a key, which must never sit in the frontend, so it is only an adapter for a future server-side proxy.
import type { PointRow, PointsData } from "../../analysis/spot";

export type ApiResult<T> = { ok: true; data: T; source: string; cached: boolean } | { ok: false; reason: string; source: string };

export const SOURCES = {
  photon: "Photon (komoot), OpenStreetMap",
  overpass: "Overpass API, OpenStreetMap uživo",
  valhalla: "Valhalla (FOSSGIS), OpenStreetMap",
  google: "Google Places",
} as const;

const env = (k: string): string | undefined => (import.meta.env as Record<string, string | undefined>)[k];
const PHOTON = env("VITE_PHOTON_URL") ?? "https://photon.komoot.io/api/";
const OVERPASS = env("VITE_OVERPASS_URL") ?? "https://overpass-api.de/api/interpreter";
const VALHALLA = env("VITE_VALHALLA_URL") ?? "https://valhalla1.openstreetmap.de";
const GOOGLE = env("VITE_GOOGLE_PLACES_URL");
const MNE_BBOX = "18.4,41.8,20.4,43.6";
const TTL = 15 * 60 * 1000;

// ---------- cache: memory first, sessionStorage second (both optional) ----------
const mem = new Map<string, { t: number; v: unknown }>();
function cacheGet<T>(key: string): T | null {
  const m = mem.get(key);
  if (m && Date.now() - m.t < TTL) return m.v as T;
  try {
    const raw = sessionStorage.getItem(`pl:${key}`);
    if (raw) {
      const o = JSON.parse(raw) as { t: number; v: T };
      if (Date.now() - o.t < TTL) { mem.set(key, o); return o.v; }
    }
  } catch { /* private mode or disabled storage: the memory cache is enough */ }
  return null;
}
function cachePut(key: string, v: unknown) {
  const o = { t: Date.now(), v };
  mem.set(key, o);
  try { sessionStorage.setItem(`pl:${key}`, JSON.stringify(o)); } catch { /* too big or blocked: ignore */ }
}

async function getJson<T>(url: string, init: RequestInit, ms: number, outer?: AbortSignal): Promise<T> {
  const c = new AbortController();
  const timer = setTimeout(() => c.abort(), ms);
  outer?.addEventListener("abort", () => c.abort(), { once: true });
  try {
    const r = await fetch(url, { ...init, signal: c.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return (await r.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

const fail = (source: string, e: unknown): { ok: false; reason: string; source: string } => ({
  ok: false,
  source,
  reason: e instanceof DOMException && e.name === "AbortError" ? "servis se nije javio na vrijeme" : "servis trenutno nije dostupan",
});

// ---------- Photon: search an address or a place ----------
export interface Hit { name: string; detail: string; lon: number; lat: number }

export async function searchPlaces(q: string, signal?: AbortSignal): Promise<ApiResult<Hit[]>> {
  const text = q.trim();
  if (text.length < 3) return { ok: true, data: [], source: SOURCES.photon, cached: true };
  const key = `photon:${text.toLowerCase()}`;
  const hit = cacheGet<Hit[]>(key);
  if (hit) return { ok: true, data: hit, source: SOURCES.photon, cached: true };
  try {
    const url = `${PHOTON}?q=${encodeURIComponent(text)}&limit=6&bbox=${MNE_BBOX}`;
    const j = await getJson<{ features: Array<{ geometry: { coordinates: [number, number] }; properties: Record<string, string | undefined> }> }>(url, {}, 7000, signal);
    const data = j.features.map((f) => {
      const p = f.properties;
      const name = p.name ?? [p.street, p.housenumber].filter(Boolean).join(" ") ?? "Bez imena";
      const detail = [p.street && p.name ? [p.street, p.housenumber].filter(Boolean).join(" ") : null, p.locality, p.city ?? p.county].filter(Boolean).join(", ");
      return { name: name || "Bez imena", detail, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] };
    });
    cachePut(key, data);
    return { ok: true, data, source: SOURCES.photon, cached: false };
  } catch (e) {
    return fail(SOURCES.photon, e);
  }
}

// ---------- Overpass: live OpenStreetMap places around a spot ----------
type Rules = Record<string, string[]>;

/** The category rules of config.json (OSM key to accepted values, "*" for any), the same ones the prepared files were built from. */
export function rulesOf(categories: Record<string, unknown>, wanted: string[]): Record<string, Rules> {
  const out: Record<string, Rules> = {};
  for (const c of wanted) if (categories[c]) out[c] = categories[c] as Rules;
  return out;
}

function tagMatches(tags: Record<string, string>, rules: Rules): boolean {
  return Object.entries(rules).some(([k, vals]) => tags[k] !== undefined && (vals.includes("*") || vals.includes(tags[k])));
}

function overpassQuery(rules: Record<string, Rules>, lon: number, lat: number, radius: number): string {
  const clauses: string[] = [];
  for (const r of Object.values(rules)) {
    for (const [k, vals] of Object.entries(r)) {
      const around = `(around:${radius},${lat.toFixed(6)},${lon.toFixed(6)})`;
      clauses.push(vals.includes("*") ? `nwr["${k}"]${around};` : `nwr["${k}"~"^(${vals.join("|")})$"]${around};`);
    }
  }
  return `[out:json][timeout:20];(${clauses.join("")});out center tags 400;`;
}

let overpassBusy: AbortController | null = null;

/** Live places of the wanted categories within `radius` m of a spot. The result has the same shape as our prepared points.json. */
export async function livePoints(categories: Record<string, unknown>, wanted: string[], lon: number, lat: number, radius: number): Promise<ApiResult<PointsData>> {
  const rules = rulesOf(categories, wanted);
  if (!Object.keys(rules).length) return { ok: true, data: { categories: wanted, points: {} }, source: SOURCES.overpass, cached: true };
  const key = `ovp:${wanted.join(",")}:${lon.toFixed(4)},${lat.toFixed(4)}:${radius}`;
  const hit = cacheGet<PointsData>(key);
  if (hit) return { ok: true, data: hit, source: SOURCES.overpass, cached: true };
  overpassBusy?.abort();
  const ctl = (overpassBusy = new AbortController());
  try {
    const body = new URLSearchParams({ data: overpassQuery(rules, lon, lat, radius) });
    const j = await getJson<{ elements: Array<{ lon?: number; lat?: number; center?: { lon: number; lat: number }; tags?: Record<string, string> }> }>(
      OVERPASS, { method: "POST", body, headers: { Accept: "*/*" } }, 30000, ctl.signal);
    const points: Record<string, PointRow[]> = Object.fromEntries(wanted.map((c) => [c, []]));
    for (const e of j.elements) {
      const lo = e.lon ?? e.center?.lon, la = e.lat ?? e.center?.lat;
      if (lo === undefined || la === undefined || !e.tags) continue;
      for (const c of Object.keys(rules)) if (tagMatches(e.tags, rules[c])) points[c].push([lo, la, e.tags.name ?? null]);
    }
    const data = { categories: wanted, points };
    cachePut(key, data);
    return { ok: true, data, source: SOURCES.overpass, cached: false };
  } catch (e) {
    return fail(SOURCES.overpass, e);
  }
}

// ---------- Valhalla: real routes and isochrones ----------
export type Costing = "pedestrian" | "auto";
export const COSTING_LABEL: Record<Costing, string> = { pedestrian: "pješice", auto: "automobilom" };
const MINUTES: Record<Costing, number[]> = { pedestrian: [5, 10, 15], auto: [3, 5, 10] };

export interface Isochrone { fc: GeoJSON.FeatureCollection; minutes: number[]; ring: Array<[number, number]> }

export async function isochrone(lon: number, lat: number, costing: Costing): Promise<ApiResult<Isochrone>> {
  const key = `iso:${costing}:${lon.toFixed(4)},${lat.toFixed(4)}`;
  const hit = cacheGet<Isochrone>(key);
  if (hit) return { ok: true, data: hit, source: SOURCES.valhalla, cached: true };
  try {
    const minutes = MINUTES[costing];
    const json = JSON.stringify({ locations: [{ lon, lat }], costing, contours: minutes.map((time) => ({ time })), polygons: true, denoise: 0.4 });
    const fc = await getJson<GeoJSON.FeatureCollection>(`${VALHALLA}/isochrone?json=${encodeURIComponent(json)}`, {}, 15000);
    // the middle contour is the one used for counting places "po putu"
    const mid = fc.features.find((f) => (f.properties as { contour?: number } | null)?.contour === minutes[1]);
    const ring = (mid?.geometry.type === "Polygon" ? mid.geometry.coordinates[0] : []) as Array<[number, number]>;
    const data = { fc, minutes, ring };
    cachePut(key, data);
    return { ok: true, data, source: SOURCES.valhalla, cached: false };
  } catch (e) {
    return fail(SOURCES.valhalla, e);
  }
}

export interface RouteSummary { minutes: number; km: number }

export async function routeTo(from: [number, number], to: [number, number], costing: Costing): Promise<ApiResult<RouteSummary>> {
  const key = `route:${costing}:${from[0].toFixed(5)},${from[1].toFixed(5)}:${to[0].toFixed(5)},${to[1].toFixed(5)}`;
  const hit = cacheGet<RouteSummary>(key);
  if (hit) return { ok: true, data: hit, source: SOURCES.valhalla, cached: true };
  try {
    const json = JSON.stringify({ locations: [{ lon: from[0], lat: from[1] }, { lon: to[0], lat: to[1] }], costing });
    const j = await getJson<{ trip: { summary: { time: number; length: number } } }>(`${VALHALLA}/route?json=${encodeURIComponent(json)}`, {}, 12000);
    const data = { minutes: j.trip.summary.time / 60, km: j.trip.summary.length };
    cachePut(key, data);
    return { ok: true, data, source: SOURCES.valhalla, cached: false };
  } catch (e) {
    return fail(SOURCES.valhalla, e);
  }
}

// ---------- Google Places: adapter for a future server-side proxy, never a key in the browser ----------
export const google = {
  configured: Boolean(GOOGLE),
  async search(q: string): Promise<ApiResult<Hit[]>> {
    if (!GOOGLE) return { ok: false, source: SOURCES.google, reason: "ključ nije podešen" };
    try {
      const j = await getJson<{ results: Hit[] }>(`${GOOGLE}?q=${encodeURIComponent(q)}`, {}, 8000);
      return { ok: true, data: j.results, source: SOURCES.google, cached: false };
    } catch (e) {
      return fail(SOURCES.google, e);
    }
  },
};
