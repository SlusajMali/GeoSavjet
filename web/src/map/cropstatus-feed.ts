// Satellite crop status load: one Planetary Computer bbox read (about 3 KB, all bands) per scene, about 48 scenes, 4 at a time.
// Keyless, nothing stored on our server. Aborting rejects and stops every request.
import { droughtSign, indices, parcelMedian, pointInPolygon, seasonLayers, SEASON_PARAMS, zoneClasses, type SeasonGrid } from "../analysis/cropstatus";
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
export interface StatusDeps { fetch: Fetch; now: () => Date; rainMinusEt0?: (p: { lon: number; lat: number }, now: Date) => Promise<number | null> }
export interface SeriesPoint { date: string; ndvi: number | null; ndre: number | null; ndmi: number | null }
export interface Zones { cls: Uint8Array; uniform: boolean; tooSmall: boolean }
export interface LatestScene { date: string; width: number; height: number; bbox: [number, number, number, number]; zones: Record<IndexKey, Zones | null> }
/** drought: null when the rain balance or last year's NDMI is not available. seasons: per-cell season NDVI, only for a drawn outline. */
export interface ParcelStatus { checked: number; failed: number; series: SeriesPoint[]; latest: LatestScene | null; drought: boolean | null; seasons?: SeasonGrid | null }

/** The 20 m read grid of a parcel: one pixel around the point without an outline. */
export function parcelGrid(p: Pick<SavedParcel, "lon" | "lat" | "polygon">) {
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

/** Thrown by loadParcelStatus: "search" when the scene search fails, "all-failed" when no scene could be read. The UI shows a plain line. */
export class StatusError extends Error {
  constructor(readonly code: "search" | "all-failed") { super(code); }
}

/** The signal stays attached until the body is read, so an abort also stops a slow body. null on any failure. */
async function get<T>(url: string, doFetch: Fetch, init: RequestInit, outer: AbortSignal, read: (r: Response) => Promise<T>, ms = 12_000): Promise<T | null> {
  if (outer.aborted) return null;
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  const stop = () => ctl.abort();
  outer.addEventListener("abort", stop);
  try {
    const res = await doFetch(url, { ...init, signal: ctl.signal });
    return res.ok ? await read(res) : null;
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

export async function loadParcelStatus(p: SavedParcel, signal: AbortSignal, deps: Partial<StatusDeps> = {}): Promise<ParcelStatus> {
  const doFetch: Fetch = deps.fetch ?? ((...a) => fetch(...a));
  const now = (deps.now ?? (() => new Date()))();
  const g = parcelGrid(p);
  const abort = () => new DOMException("aborted", "AbortError");
  // two years for the series, and back to April of the season two before the current one for "Gdje saditi"
  const seasonYear = now.getUTCMonth() + 1 >= SEASON_PARAMS.FIRST_MONTH ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  const twoYears = new Date(now.getTime() - 730 * DAY).toISOString().slice(0, 10);
  const from = [`${seasonYear - SEASON_PARAMS.SEASONS + 1}-04-01`, twoYears].sort()[0];
  // one search answers at most 500 items, so the series window and the older seasons are two searches; the older one may fail alone
  const find = (start: string, end: string) => get(PC_STAC_URL, doFetch, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      collections: ["sentinel-2-l2a"],
      intersects: { type: "Point", coordinates: [p.lon, p.lat] },
      datetime: `${start}T00:00:00Z/${end}`,
      query: { "eo:cloud_cover": { lte: 60 } },
      limit: 500,
      fields: { include: ["id", "properties.datetime", "properties.eo:cloud_cover", "properties.s2:processing_baseline"], exclude: ["assets", "links", "geometry", "bbox"] },
    }),
  }, signal, (r) => r.json());
  const outlinedSearch = !!(p.polygon && p.polygon.length >= 3) && from < twoYears;
  const [search, older] = await Promise.all([find(twoYears, now.toISOString()), outlinedSearch ? find(from, `${twoYears}T00:00:00Z`) : Promise.resolve(null)]);
  if (signal.aborted) throw abort();
  if (!search) throw new StatusError("search");
  const inSeason = (d: string) => Number(d.slice(5, 7)) >= SEASON_PARAMS.FIRST_MONTH && Number(d.slice(5, 7)) <= SEASON_PARAMS.LAST_MONTH;
  // older than two years only growing-season scenes count (they feed the seasons, not the series)
  const scenes = pickScenes([...parseScenes(search), ...parseScenes(older).filter((s) => s.date < twoYears && inSeason(s.date))]);
  const outlined = !!(p.polygon && p.polygon.length >= 3);
  const seasonScenes: { date: string; ndvi: Float32Array }[] = [];

  const series: SeriesPoint[] = [];
  // object holder: TS does not track assignments made inside the worker closure
  const best: { v: { scene: LatestScene; idx: ReturnType<typeof indices>; med: Record<IndexKey, number | null> } | null } = { v: null };
  let failed = 0;
  let next = 0;
  const worker = async () => {
    while (next < scenes.length && !signal.aborted) {
      const s = scenes[next++];
      const q = new URLSearchParams([["collection", "sentinel-2-l2a"], ["item", s.id], ["assets", "B04"], ["assets", "B05"], ["assets", "B08"], ["assets", "B8A"], ["assets", "B11"], ["assets", "SCL"], ["width", String(g.w)], ["height", String(g.h)], ["resampling", "nearest"]]);
      const parsed = await get(`${PC_BBOX_URL}/${g.bbox.map((x) => x.toFixed(6)).join(",")}.npy?${q}`, doFetch, {}, signal, async (r) => parseNpy(await r.arrayBuffer()));
      if (!parsed || parsed.shape[0] !== 7 || parsed.shape[1] !== g.h || parsed.shape[2] !== g.w) { if (!signal.aborted) failed++; continue; }
      const idx = indices(parsed.data, parsed.shape);
      const med = { ndvi: parcelMedian(idx.ndvi, idx.clear, g.inside), ndre: parcelMedian(idx.ndre, idx.clear, g.inside), ndmi: parcelMedian(idx.ndmi, idx.clear, g.inside) };
      if (med.ndvi === null) continue; // under 80 % of the parcel clear: the scene does not count
      if (outlined) seasonScenes.push({ date: s.date, ndvi: idx.ndvi.map((v, i) => (idx.clear[i] && g.inside[i] ? v : NaN)) });
      if (s.date < twoYears) continue;
      series.push({ date: s.date, ...med });
      const month = Number(s.date.slice(5, 7));
      if (month >= 4 && month <= 10 && (!best.v || s.date > best.v.scene.date)) best.v = { scene: { date: s.date, width: g.w, height: g.h, bbox: g.bbox, zones: { ndvi: null, ndre: null, ndmi: null } }, idx, med };
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  if (signal.aborted) throw abort();
  if (scenes.length && failed === scenes.length) throw new StatusError("all-failed");
  series.sort((a, b) => a.date.localeCompare(b.date));

  const latest = best.v?.scene ?? null;
  if (best.v) {
    for (const k of INDEX_KEYS) { const m = best.v.med[k]; if (m !== null) best.v.scene.zones[k] = zoneClasses(best.v.idx[k], g.inside, m); }
  }

  let drought: boolean | null = null;
  const last = series[series.length - 1];
  const lastNdmi = last?.ndmi ?? null;
  // a stale scene says nothing about now: the newest scene must be at most 30 days old
  if (lastNdmi !== null && now.getTime() - Date.parse(last.date) <= 30 * DAY) {
    const target = Date.parse(last.date) - 365 * DAY;
    const before = series.filter((x) => x.ndmi !== null && Math.abs(Date.parse(x.date) - target) <= 15 * DAY).sort((a, b) => Math.abs(Date.parse(a.date) - target) - Math.abs(Date.parse(b.date) - target))[0];
    const month = Number(last.date.slice(5, 7));
    if (before && month >= 4 && month <= 10) {
      const bal = await (deps.rainMinusEt0 ?? ((q, n) => defaultRainMinusEt0(q, n)))(p, now).catch(() => null);
      if (signal.aborted) throw abort();
      if (bal !== null) drought = droughtSign(lastNdmi, before.ndmi as number, bal, month);
    }
  }
  const seasons: SeasonGrid | null = outlined ? { width: g.w, height: g.h, bbox: g.bbox, inside: g.inside, years: seasonLayers(seasonScenes, g.w * g.h) } : null;
  return { checked: scenes.length, failed, series, latest, drought, seasons };
}
