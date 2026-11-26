// Nearest place name for a spot (Photon reverse geocoding, OpenStreetMap data). Only the coordinates leave the browser.
// Times out, can be aborted, caches per point; every failure resolves to null so the wording falls back to the map number.
import { PHOTON_URL } from "./api";

type Fetch = typeof fetch;
const REVERSE_URL = PHOTON_URL.replace(/api\/?$/, "reverse");
const PLACES = new Set(["village", "hamlet", "suburb", "town", "city", "neighbourhood", "quarter", "locality"]);
const MAX_LEN = 48;
const cache = new Map<string, string | null>();

interface Feat { geometry?: { coordinates?: number[] }; properties?: { name?: string; osm_key?: string; osm_value?: string } }

/** The nearest named village, suburb or town of a Photon answer. Pure. */
export function parsePlaceName(json: unknown, lon: number, lat: number): string | null {
  const feats = (json as { features?: Feat[] } | null)?.features ?? [];
  const k = Math.cos((lat * Math.PI) / 180);
  let best: { d: number; name: string } | null = null;
  for (const f of feats) {
    const c = f.geometry?.coordinates;
    const p = f.properties;
    if (!c || c.length < 2 || !p?.name?.trim() || p.osm_key !== "place" || !PLACES.has(p.osm_value ?? "")) continue;
    const d = ((c[0] - lon) * k) ** 2 + (c[1] - lat) ** 2;
    if (!best || d < best.d) best = { d, name: p.name.trim() };
  }
  if (!best) return null;
  return best.name.length > MAX_LEN ? `${best.name.slice(0, MAX_LEN - 1)}…` : best.name;
}

export async function nearestPlaceName(lon: number, lat: number, o: { signal?: AbortSignal; doFetch?: Fetch; ms?: number } = {}): Promise<string | null> {
  const key = `${lon.toFixed(3)},${lat.toFixed(3)}`;
  if (cache.has(key)) return cache.get(key)!;
  if (o.signal?.aborted) return null;
  const ctl = new AbortController();
  const stop = () => ctl.abort();
  o.signal?.addEventListener("abort", stop);
  const timer = setTimeout(stop, o.ms ?? 5000);
  try {
    const q = new URLSearchParams({ lat: String(lat), lon: String(lon), lang: "default", limit: "10", radius: "10" });
    q.append("layer", "locality");
    q.append("layer", "district");
    q.append("layer", "city");
    const res = await (o.doFetch ?? ((...a) => fetch(...a)))(`${REVERSE_URL}?${q}`, { signal: ctl.signal });
    if (!res.ok) return null;
    const name = parsePlaceName(await res.json(), lon, lat);
    cache.set(key, name);
    return name;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    o.signal?.removeEventListener("abort", stop);
  }
}
