// Satellite crop status load: one Planetary Computer bbox read (about 3 KB, all bands) per scene, about 48 scenes, 4 at a time.
// Keyless, nothing stored on our server. Aborting rejects and stops every request.
import { droughtSign, indices, parcelMedian, pointInPolygon, zoneClasses } from "../analysis/cropstatus";
import { parseNpy } from "../analysis/npy";
import { PC_STAC_URL, parseScenes, pickScenes } from "../analysis/ndvi";
import type { SavedParcel } from "../data/parcels";
import { fetchSeasonDaily } from "./api";

export const PC_BBOX_URL = "https://planetarycomputer.microsoft.com/api/data/v1/item/bbox";
const DAY = 86_400_000;
const PIXEL_M = 20;
const MAX_SIDE = 100;
const INDEX_KEYS = ["ndvi", "ndre", "ndmi"] as const;
type IndexKey = (typeof INDEX_KEYS)[number];

type Fetch = typeof fetch;
export type StatusParcel = SavedParcel & { polygon?: [number, number][] };
export interface StatusDeps { fetch: Fetch; now: () => Date; rainMinusEt0?: (p: { lon: number; lat: number }, now: Date) => Promise<number | null> }
export interface SeriesPoint { date: string; ndvi: number | null; ndre: number | null; ndmi: number | null }
export interface Zones { cls: Uint8Array; uniform: boolean; tooSmall: boolean }
export interface LatestScene { date: string; width: number; height: number; bbox: [number, number, number, number]; zones: Record<IndexKey, Zones | null> }
/** drought: null when the rain balance or last year's NDMI is not available. */
export interface ParcelStatus { checked: number; failed: number; series: SeriesPoint[]; latest: LatestScene | null; drought: boolean | null }

function grid(p: StatusParcel) {
  const poly = p.polygon && p.polygon.length >= 3 ? p.polygon : null;
  const mLat = 111_320, mLon = 111_320 * Math.cos((p.lat * Math.PI) / 180);
  if (!poly) {
    const dx = 10 / mLon, dy = 10 / mLat; // one pixel around the point
    return { bbox: [p.lon - dx, p.lat - dy, p.lon + dx, p.lat + dy] as [number, number, number, number], w: 1, h: 1, inside: Uint8Array.of(1) };
  }
  const lons = poly.map((c) => c[0]), lats = poly.map((c) => c[1]);
  const bbox: [number, number, number, number] = [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
  const w = Math.max(1, Math.min(MAX_SIDE, Math.round(((bbox[2] - bbox[0]) * mLon) / PIXEL_M)));
  const h = Math.max(1, Math.min(MAX_SIDE, Math.round(((bbox[3] - bbox[1]) * mLat) / PIXEL_M)));
  const inside = new Uint8Array(w * h);
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
    // row 0 is the north edge
    inside[r * w + c] = pointInPolygon(bbox[0] + ((c + 0.5) / w) * (bbox[2] - bbox[0]), bbox[3] - ((r + 0.5) / h) * (bbox[3] - bbox[1]), poly) ? 1 : 0;
  }
  return { bbox, w, h, inside };
}

async function get(url: string, doFetch: Fetch, init: RequestInit, outer: AbortSignal, ms = 12_000): Promise<Response | null> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  const stop = () => ctl.abort();
  outer.addEventListener("abort", stop);
  try {
    const res = await doFetch(url, { ...init, signal: ctl.signal });
    return res.ok ? res : null;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
    outer.removeEventListener("abort", stop);
  }
}

const defaultRainMinusEt0: NonNullable<StatusDeps["rainMinusEt0"]> = async (p, now) => {
  const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
  const days = await fetchSeasonDaily(p.lon, p.lat, iso(now.getTime() - 31 * DAY), iso(now.getTime() - DAY));
  const ok = days?.filter((d) => d.rainMm !== null && d.et0Mm !== null) ?? [];
  return ok.length >= 25 ? ok.reduce((s, d) => s + (d.rainMm as number) - (d.et0Mm as number), 0) : null;
};

export async function loadParcelStatus(p: StatusParcel, signal: AbortSignal, deps: Partial<StatusDeps> = {}): Promise<ParcelStatus> {
  const doFetch: Fetch = deps.fetch ?? ((...a) => fetch(...a));
  const now = (deps.now ?? (() => new Date()))();
  const g = grid(p);
  const abort = () => new DOMException("aborted", "AbortError");
  const from = new Date(now.getTime() - 730 * DAY).toISOString().slice(0, 10);
  const search = await get(PC_STAC_URL, doFetch, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      collections: ["sentinel-2-l2a"],
      intersects: { type: "Point", coordinates: [p.lon, p.lat] },
      datetime: `${from}T00:00:00Z/${now.toISOString()}`,
      query: { "eo:cloud_cover": { lte: 60 } },
      limit: 500,
      fields: { include: ["id", "properties.datetime", "properties.eo:cloud_cover", "properties.s2:processing_baseline"], exclude: ["assets", "links", "geometry", "bbox"] },
    }),
  }, signal);
  if (signal.aborted) throw abort();
  if (!search) throw new Error("scene search failed");
  const scenes = pickScenes(parseScenes(await search.json().catch(() => null)));

  const series: SeriesPoint[] = [];
  let latest: LatestScene | null = null;
  let latestIdx: ReturnType<typeof indices> | null = null;
  let latestMed: Record<IndexKey, number | null> | null = null;
  let failed = 0;
  let next = 0;
  const worker = async () => {
    while (next < scenes.length && !signal.aborted) {
      const s = scenes[next++];
      const q = new URLSearchParams([["collection", "sentinel-2-l2a"], ["item", s.id], ["assets", "B04"], ["assets", "B05"], ["assets", "B08"], ["assets", "B8A"], ["assets", "B11"], ["assets", "SCL"], ["width", String(g.w)], ["height", String(g.h)], ["resampling", "nearest"]]);
      const res = await get(`${PC_BBOX_URL}/${g.bbox.map((x) => x.toFixed(6)).join(",")}.npy?${q}`, doFetch, {}, signal);
      let parsed: ReturnType<typeof parseNpy> | null = null;
      try { parsed = res ? parseNpy(await res.arrayBuffer()) : null; } catch { parsed = null; }
      if (!parsed || parsed.shape[0] !== 7 || parsed.shape[1] !== g.h || parsed.shape[2] !== g.w) { if (!signal.aborted) failed++; continue; }
      const idx = indices(parsed.data, parsed.shape);
      const med = { ndvi: parcelMedian(idx.ndvi, idx.clear, g.inside), ndre: parcelMedian(idx.ndre, idx.clear, g.inside), ndmi: parcelMedian(idx.ndmi, idx.clear, g.inside) };
      if (med.ndvi === null) continue; // under 80 % of the parcel clear: the scene does not count
      series.push({ date: s.date, ...med });
      const month = Number(s.date.slice(5, 7));
      if (month >= 4 && month <= 10 && (!latest || s.date > latest.date)) { latest = { date: s.date, width: g.w, height: g.h, bbox: g.bbox, zones: { ndvi: null, ndre: null, ndmi: null } }; latestIdx = idx; latestMed = med; }
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  if (signal.aborted) throw abort();
  if (scenes.length && failed === scenes.length) throw new Error("no scene could be read");
  series.sort((a, b) => a.date.localeCompare(b.date));

  if (latest && latestIdx && latestMed) {
    for (const k of INDEX_KEYS) { const m = latestMed[k]; if (m !== null) (latest as LatestScene).zones[k] = zoneClasses(latestIdx[k], g.inside, m); }
  }

  let drought: boolean | null = null;
  const lastNdmi = series.length ? series[series.length - 1].ndmi : null;
  if (lastNdmi !== null) {
    const target = Date.parse(series[series.length - 1].date) - 365 * DAY;
    const before = series.filter((x) => x.ndmi !== null && Math.abs(Date.parse(x.date) - target) <= 15 * DAY).sort((a, b) => Math.abs(Date.parse(a.date) - target) - Math.abs(Date.parse(b.date) - target))[0];
    const month = now.getUTCMonth() + 1;
    if (before && month >= 4 && month <= 10) {
      const bal = await (deps.rainMinusEt0 ?? ((q, n) => defaultRainMinusEt0(q, n)))(p, now).catch(() => null);
      if (signal.aborted) throw abort();
      if (bal !== null) drought = droughtSign(lastNdmi, before.ndmi as number, bal, month);
    }
  }
  return { checked: scenes.length, failed, series, latest, drought };
}
