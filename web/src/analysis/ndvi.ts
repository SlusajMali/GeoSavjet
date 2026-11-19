// Parcel vegetation history: Sentinel-2 L2A NDVI at one point, last 24 months, clouds removed with the SCL band.
// Source: Microsoft Planetary Computer (keyless STAC search + Data API point reads, CORS open). One point read is about
// 100 bytes, while reading the same pixel from the raw COGs (Earth Search) costs a whole 1024 x 1024 tile per band (about 1.5 MB).
// Nothing is stored on a server; the browser asks Planetary Computer directly.

type Fetch = typeof fetch;

export const PC_STAC_URL = "https://planetarycomputer.microsoft.com/api/stac/v1/search";
export const PC_POINT_URL = "https://planetarycomputer.microsoft.com/api/data/v1/item/point";
/** SCL classes kept: 4 vegetation, 5 bare soil, 6 water, 7 unclassified. Clouds, shadows, cirrus, snow and saturated pixels go. */
export const CLEAR_SCL = new Set([4, 5, 6, 7]);
/** Scenes with more cloud than this over the whole 110 km tile are not even read. */
const MAX_SCENE_CLOUD = 60;
const DAY = 86_400_000;

export interface Scene { id: string; date: string; cloud: number; baseline: number }
export interface NdviPoint { date: string; ndvi: number }

/** NDVI from L2A digital numbers. Processing baseline 04.00 and newer (from 2022-01-25) adds 1000 to every value. */
export function ndviFromDn(b04: number, b08: number, baseline: number): number | null {
  const off = baseline >= 4 ? 1000 : 0;
  const red = b04 - off;
  const nir = b08 - off;
  if (b04 === 0 || b08 === 0 || red + nir <= 0) return null; // 0 is nodata
  return Math.max(-1, Math.min(1, (nir - red) / (nir + red)));
}

/** Keep the least cloudy scene of every half month: about 48 point reads for two years instead of 250. */
export function pickScenes(scenes: Scene[]): Scene[] {
  const best = new Map<string, Scene>();
  for (const s of scenes) {
    const key = `${s.date.slice(0, 7)}-${Number(s.date.slice(8, 10)) <= 15 ? "a" : "b"}`;
    const had = best.get(key);
    if (!had || s.cloud < had.cloud) best.set(key, s);
  }
  return [...best.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** Shape the STAC search answer. Pure. */
export function parseScenes(json: unknown): Scene[] {
  const feats = (json as { features?: { id?: string; properties?: Record<string, unknown> }[] } | null)?.features ?? [];
  const out: Scene[] = [];
  for (const f of feats) {
    const p = f.properties ?? {};
    const date = typeof p.datetime === "string" ? p.datetime.slice(0, 10) : "";
    if (!f.id || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    out.push({ id: f.id, date, cloud: Number(p["eo:cloud_cover"] ?? 100), baseline: Number(p["s2:processing_baseline"] ?? 5) });
  }
  return out;
}

/** One point read: NDVI, or null when the pixel is cloudy, shadowed, snowy or empty. Pure. */
export function readPoint(json: unknown, baseline: number): number | null {
  const v = (json as { values?: (number | null)[] } | null)?.values;
  if (!v || v.length < 3 || v.some((x) => typeof x !== "number")) return null;
  const [b04, b08, scl] = v as number[];
  return CLEAR_SCL.has(scl) ? ndviFromDn(b04, b08, baseline) : null;
}

export interface YearSplit { recent: NdviPoint[]; before: NdviPoint[]; recentMean: number | null; beforeMean: number | null }

/** Last 12 months against the 12 months before them. Pure. */
export function splitYears(points: NdviPoint[], now: Date): YearSplit {
  const cut = new Date(now.getTime() - 365 * DAY).toISOString().slice(0, 10);
  const recent = points.filter((p) => p.date > cut);
  const before = points.filter((p) => p.date <= cut);
  const mean = (a: NdviPoint[]) => (a.length ? a.reduce((s, p) => s + p.ndvi, 0) / a.length : null);
  return { recent, before, recentMean: mean(recent), beforeMean: mean(before) };
}

async function getJson(url: string, doFetch: Fetch, init: RequestInit = {}, ms = 12_000, outer?: AbortSignal): Promise<unknown | null> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  const stop = () => ctl.abort();
  outer?.addEventListener("abort", stop);
  try {
    const res = await doFetch(url, { ...init, signal: ctl.signal });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
    outer?.removeEventListener("abort", stop);
  }
}

/** checked: scenes asked for; failed: point reads the service did not answer (timeouts, errors). */
export interface NdviHistory { points: NdviPoint[]; checked: number; failed: number }

/** NDVI history for a point over the last 24 months. null when the service does not answer or the caller aborted (card closed). */
export async function fetchNdviHistory(lon: number, lat: number, now = new Date(), doFetch: Fetch = (...a) => fetch(...a), signal?: AbortSignal): Promise<NdviHistory | null> {
  const from = new Date(now.getTime() - 730 * DAY).toISOString().slice(0, 10);
  const search = await getJson(PC_STAC_URL, doFetch, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      collections: ["sentinel-2-l2a"],
      intersects: { type: "Point", coordinates: [lon, lat] },
      datetime: `${from}T00:00:00Z/${now.toISOString()}`,
      query: { "eo:cloud_cover": { lte: MAX_SCENE_CLOUD } },
      limit: 500,
      fields: { include: ["id", "properties.datetime", "properties.eo:cloud_cover", "properties.s2:processing_baseline"], exclude: ["assets", "links", "geometry", "bbox"] },
    }),
  }, 12_000, signal);
  if (search === null || signal?.aborted) return null;
  const scenes = pickScenes(parseScenes(search));
  const points: NdviPoint[] = [];
  let failed = 0;
  // 4 reads at a time: polite to a free service and still about 10 s for two years
  let next = 0;
  const worker = async () => {
    while (next < scenes.length && !signal?.aborted) {
      const s = scenes[next++];
      const q = new URLSearchParams([["collection", "sentinel-2-l2a"], ["item", s.id], ["assets", "B04"], ["assets", "B08"], ["assets", "SCL"]]);
      const json = await getJson(`${PC_POINT_URL}/${lon.toFixed(6)},${lat.toFixed(6)}?${q}`, doFetch, {}, 12_000, signal);
      if (json === null) { failed++; continue; }
      const ndvi = readPoint(json, s.baseline);
      if (ndvi !== null) points.push({ date: s.date, ndvi });
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  if (signal?.aborted || (scenes.length && failed === scenes.length)) return null;
  points.sort((a, b) => a.date.localeCompare(b.date));
  return { points, checked: scenes.length, failed };
}
