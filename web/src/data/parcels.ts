// Saved parcels in this browser only (localStorage). Several parcels, one active, JSON export/import for backup.
import type { KeyValue } from "../agent/history";

export interface SavedParcel { id: string; name?: string; cropId: string; slug: string; lon: number; lat: number; createdAt: string }
export const PARCELS_KEY = "gs:parcele:v1";
export const ACTIVE_KEY = "gs:parcele:aktivna";
export const LEGACY_KEY = "gs:parcela"; // old single record, read once, left in place
export const MAX_PARCELS = 50;
export const MAX_NAME = 60;
const MAX_IMPORT_CHARS = 1_000_000;
const MAX_ID = 64;
export const LEGACY_ID = "legacy"; // fixed, so a migration that cannot be written still gives the same id on every read
// Montenegro with a margin; storage and import files are untrusted
const LON = [18.4, 20.4], LAT = [41.8, 43.6];
const CROP_ID = /^[a-z_]{2,30}$/; // no crop id list in web/src to check against

export interface ParcelExport { schema: 1; exportedAt: string; parcels: SavedParcel[] }

const cleanName = (n: unknown) => (typeof n === "string" ? n.trim().slice(0, MAX_NAME) : "");

/** A valid parcel or null. `fill` supplies id and createdAt for records that predate them, called only for a valid record. */
function clean(x: unknown, fill?: () => { id: string; createdAt: string }): SavedParcel | null {
  if (!x || typeof x !== "object") return null;
  const r = x as Record<string, unknown>;
  if (typeof r.cropId !== "string" || !CROP_ID.test(r.cropId) || typeof r.slug !== "string" || !r.slug) return null;
  if (typeof r.lon !== "number" || !(r.lon >= LON[0] && r.lon <= LON[1]) || typeof r.lat !== "number" || !(r.lat >= LAT[0] && r.lat <= LAT[1])) return null;
  const hasId = typeof r.id === "string" && r.id, hasAt = typeof r.createdAt === "string" && r.createdAt;
  const f = hasId && hasAt ? undefined : fill?.();
  const id = hasId ? (r.id as string) : f?.id;
  const createdAt = hasAt ? (r.createdAt as string) : f?.createdAt;
  if (!id || id.length > MAX_ID || !createdAt) return null;
  const name = cleanName(r.name);
  return { id, ...(name ? { name } : {}), cropId: r.cropId, slug: r.slug, lon: r.lon, lat: r.lat, createdAt };
}

export function parcelStore(storage: KeyValue | null, now: () => Date = () => new Date(), uuid: () => string = () => crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`) {
  const read = (key: string): unknown => {
    try {
      const raw = storage?.getItem(key);
      return raw == null ? undefined : JSON.parse(raw);
    } catch {
      return null;
    }
  };
  const write = (all: SavedParcel[]): boolean => {
    if (!storage) return false;
    try {
      storage.setItem(PARCELS_KEY, JSON.stringify(all));
      return true;
    } catch {
      return false; // private window, blocked or full storage
    }
  };

  function list(): SavedParcel[] {
    const raw = read(PARCELS_KEY);
    if (raw === undefined) {
      const old = clean(read(LEGACY_KEY), () => ({ id: LEGACY_ID, createdAt: now().toISOString() }));
      if (!old) return [];
      write([old]);
      return [old];
    }
    return Array.isArray(raw) ? raw.map((x) => clean(x)).filter((p): p is SavedParcel => p !== null) : [];
  }

  const get = (id: string) => list().find((p) => p.id === id) ?? null;

  function active(): SavedParcel | null {
    const all = list();
    const id = read(ACTIVE_KEY);
    return all.find((p) => p.id === id) ?? all[all.length - 1] ?? null;
  }

  function setActive(id: string): boolean {
    if (!storage || !get(id)) return false;
    try {
      storage.setItem(ACTIVE_KEY, JSON.stringify(id));
      return true;
    } catch {
      return false;
    }
  }

  function save(p: Omit<SavedParcel, "id" | "createdAt"> & { id?: string }): SavedParcel | null {
    const all = list();
    const prev = p.id ? all.find((x) => x.id === p.id) : undefined;
    if (!prev && all.length >= MAX_PARCELS) return null;
    const next = clean({ ...p, id: prev?.id ?? p.id ?? uuid(), createdAt: prev?.createdAt ?? now().toISOString() });
    if (!next) return null;
    return write(prev ? all.map((x) => (x.id === next.id ? next : x)) : [...all, next]) ? next : null;
  }

  function remove(id: string): boolean {
    const all = list();
    if (!all.some((p) => p.id === id) || !write(all.filter((p) => p.id !== id))) return false;
    if (read(ACTIVE_KEY) === id) { try { storage?.removeItem(ACTIVE_KEY); } catch { /* active() falls back to the newest */ } }
    return true;
  }

  const find = (cropId: string, lon: number, lat: number) =>
    list().find((p) => p.cropId === cropId && p.lon === lon && p.lat === lat) ?? null;

  const exportJson = () => JSON.stringify({ schema: 1, exportedAt: now().toISOString(), parcels: list() } satisfies ParcelExport, null, 2);

  function importJson(text: string): { added: number; updated: number } | { error: "format" | "schema" | "size" | "storage" } {
    if (text.length > MAX_IMPORT_CHARS) return { error: "size" };
    let doc: unknown;
    try { doc = JSON.parse(text); } catch { return { error: "format" }; }
    if (!doc || typeof doc !== "object") return { error: "format" };
    if ((doc as ParcelExport).schema !== 1) return { error: "schema" };
    if (!Array.isArray((doc as ParcelExport).parcels)) return { error: "format" };
    const all = list();
    let added = 0, updated = 0;
    for (const x of (doc as ParcelExport).parcels) {
      const p = clean(x);
      if (!p) continue;
      const at = all.findIndex((q) => q.id === p.id);
      if (at >= 0) { all[at] = p; updated++; } else { all.push(p); added++; }
    }
    if ((doc as ParcelExport).parcels.length && !added && !updated) return { error: "schema" };
    if (all.length > MAX_PARCELS) return { error: "size" };
    return write(all) ? { added, updated } : { error: "storage" };
  }

  return { list, get, active, setActive, save, remove, find, exportJson, importJson };
}
