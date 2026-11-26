// Dnevnik radova: what the farmer did on a parcel, kept in this browser only (localStorage). The app records, it never advises.
import type { KeyValue } from "../agent/history";
import type { Irrigation } from "./parcels";

export type WorkKind = "prskanje" | "navodnjavanje" | "đubrenje" | "obrada" | "berba";
export type AmountUnit = "l" | "kg" | "mm" | "h";
export interface DiaryEntry {
  id: string;
  parcelId: string;
  date: string; // ISO day
  kind: WorkKind;
  note?: string;
  product?: string; // the farmer's own record, never suggested
  amount?: { value: number; unit: AmountUnit };
  areaShare?: number; // 0..1
  yieldKg?: number; // berba only
  createdAt: string;
  updatedAt: string;
}
export type DiaryInput = Omit<DiaryEntry, "id" | "parcelId" | "createdAt" | "updatedAt">;
export interface DiaryExport { schema: 1; parcel: { id: string; name?: string; cropId: string; slug: string }; entries: DiaryEntry[] }

export const DIARY_CAP = 2000;
export const KINDS: WorkKind[] = ["prskanje", "navodnjavanje", "đubrenje", "obrada", "berba"];
const UNITS: AmountUnit[] = ["l", "kg", "mm", "h"];
const MAX_NOTE = 500;
const MAX_PRODUCT = 100;
const MAX_ID = 64;
const MAX_IMPORT_CHARS = 2_000_000;
const MAX_DAY_MM = 200; // same cap as the Zalio sam log
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const VIRTUAL = "zalio:";
const PROBE = "gs:dnevnik:probe";

export const diaryKey = (parcelId: string) => `gs:dnevnik:v1:${parcelId}`;

/** "geosavjet-dnevnik-gornja-njiva-2026-11-26.json" */
export function exportName(parcel: { name?: string }, date: string): string {
  const slug = (parcel.name ?? "").toLowerCase().replace(/đ/g, "dj").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `geosavjet-dnevnik-${slug || "parcela"}-${date}.json`;
}

/** A valid entry or null; storage and import files are untrusted. Text is trimmed and cut, ids get no say here. */
function clean(x: unknown): DiaryEntry | null {
  if (!x || typeof x !== "object") return null;
  const r = x as Record<string, unknown>;
  if (typeof r.id !== "string" || !r.id || r.id.length > MAX_ID || typeof r.parcelId !== "string" || !r.parcelId) return null;
  if (typeof r.date !== "string" || !DATE.test(r.date) || !KINDS.includes(r.kind as WorkKind)) return null;
  if (typeof r.createdAt !== "string" || typeof r.updatedAt !== "string") return null;
  const e: DiaryEntry = { id: r.id, parcelId: r.parcelId, date: r.date, kind: r.kind as WorkKind, createdAt: r.createdAt, updatedAt: r.updatedAt };
  if (r.note !== undefined) {
    if (typeof r.note !== "string") return null;
    if (r.note.trim()) e.note = r.note.trim().slice(0, MAX_NOTE);
  }
  if (r.product !== undefined) {
    if (typeof r.product !== "string") return null;
    if (r.product.trim()) e.product = r.product.trim().slice(0, MAX_PRODUCT);
  }
  if (r.amount !== undefined) {
    const a = r.amount as { value?: unknown; unit?: unknown } | null;
    if (!a || typeof a.value !== "number" || !(a.value > 0) || !Number.isFinite(a.value) || !UNITS.includes(a.unit as AmountUnit)) return null;
    e.amount = { value: a.value, unit: a.unit as AmountUnit };
  }
  if (r.areaShare !== undefined) {
    if (typeof r.areaShare !== "number" || !(r.areaShare >= 0 && r.areaShare <= 1)) return null;
    e.areaShare = r.areaShare;
  }
  if (r.yieldKg !== undefined) {
    if (e.kind !== "berba" || typeof r.yieldKg !== "number" || !(r.yieldKg >= 0) || !Number.isFinite(r.yieldKg)) return null;
    e.yieldKg = r.yieldKg;
  }
  return e;
}

const newestFirst = (a: DiaryEntry, b: DiaryEntry) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0);

export function diaryStore(storage: KeyValue | null, now: () => Date = () => new Date(), uuid: () => string = () => crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`) {
  const read = (parcelId: string): DiaryEntry[] => {
    try {
      const raw = storage?.getItem(diaryKey(parcelId));
      const a = raw == null ? [] : JSON.parse(raw);
      return Array.isArray(a) ? a.map(clean).filter((e): e is DiaryEntry => e !== null) : [];
    } catch {
      return [];
    }
  };
  const write = (parcelId: string, all: DiaryEntry[]): boolean => {
    if (!storage) return false;
    try {
      storage.setItem(diaryKey(parcelId), JSON.stringify([...all].sort(newestFirst)));
      return true;
    } catch {
      return false; // private window, blocked or full storage
    }
  };

  /** False in a private window or with blocked storage: the UI says the diary will not be kept. */
  function available(): boolean {
    if (!storage) return false;
    try {
      storage.setItem(PROBE, "1");
      storage.removeItem(PROBE);
      return true;
    } catch {
      return false;
    }
  }

  const list = (parcelId: string) => read(parcelId).sort(newestFirst);

  /** Null on bad input, a full diary (cap) or blocked storage. */
  function add(parcelId: string, input: DiaryInput): DiaryEntry | null {
    const all = read(parcelId);
    const at = now().toISOString();
    const e = clean({ ...input, id: uuid(), parcelId, createdAt: at, updatedAt: at });
    if (!e || all.length >= DIARY_CAP) return null;
    return write(parcelId, [...all, e]) ? e : null;
  }

  function update(parcelId: string, id: string, patch: Partial<DiaryInput>): DiaryEntry | null {
    const all = read(parcelId);
    const prev = all.find((e) => e.id === id);
    if (!prev) return null;
    const next = clean({ ...prev, ...patch, id, parcelId, createdAt: prev.createdAt, updatedAt: now().toISOString() });
    return next && write(parcelId, all.map((e) => (e.id === id ? next : e))) ? next : null;
  }

  function remove(parcelId: string, id: string): boolean {
    const all = read(parcelId);
    return all.some((e) => e.id === id) && write(parcelId, all.filter((e) => e.id !== id));
  }

  const exportJson = (parcel: DiaryExport["parcel"]) => JSON.stringify({ schema: 1, parcel, entries: list(parcel.id) } satisfies DiaryExport, null, 2);

  /** Entries land on `parcelId`. Same id: the newer updatedAt wins. Nothing is ever deleted; `skipped` counts invalid entries. */
  function importJson(parcelId: string, text: string): { added: number; updated: number; skipped: number } | { error: "format" | "schema" | "size" | "storage" } {
    if (text.length > MAX_IMPORT_CHARS) return { error: "size" };
    let doc: unknown;
    try { doc = JSON.parse(text); } catch { return { error: "format" }; }
    if (!doc || typeof doc !== "object") return { error: "format" };
    if ((doc as DiaryExport).schema !== 1) return { error: "schema" };
    if (!Array.isArray((doc as DiaryExport).entries)) return { error: "format" };
    const all = read(parcelId);
    let added = 0, updated = 0, skipped = 0;
    for (const x of (doc as DiaryExport).entries) {
      const e = x && typeof x === "object" ? clean({ ...x, parcelId }) : null;
      if (!e) { skipped++; continue; }
      const at = all.findIndex((q) => q.id === e.id);
      if (at < 0) { all.push(e); added++; } else if (e.updatedAt > all[at].updatedAt) { all[at] = e; updated++; }
    }
    if (all.length > DIARY_CAP) return { error: "size" };
    return write(parcelId, all) ? { added, updated, skipped } : { error: "storage" };
  }

  return { available, list, add, update, remove, exportJson, importJson };
}

/** The parcel's Zalio sam log shown as navodnjavanje entries. Never stored here: the log stays the one source. */
export function withIrrigations(parcelId: string, entries: DiaryEntry[], irrigations: Irrigation[] = []): DiaryEntry[] {
  const virtual = irrigations.map((i): DiaryEntry => ({ id: `${VIRTUAL}${i.date}`, parcelId, date: i.date, kind: "navodnjavanje", amount: { value: i.mm, unit: "mm" }, createdAt: `${i.date}T00:00:00.000Z`, updatedAt: `${i.date}T00:00:00.000Z` }));
  return [...entries, ...virtual].sort(newestFirst);
}

/** Input for the water balance: the Zalio sam log plus stored navodnjavanje entries in mm, summed per day. A merged list is safe: its virtual entries are skipped. */
export function balanceIrrigations(irrigations: Irrigation[], entries: DiaryEntry[]): Irrigation[] {
  const days = new Map(irrigations.map((i) => [i.date, i.mm]));
  for (const e of entries) {
    if (e.kind !== "navodnjavanje" || e.amount?.unit !== "mm" || e.id.startsWith(VIRTUAL)) continue;
    days.set(e.date, (days.get(e.date) ?? 0) + Math.round(e.amount.value));
  }
  return [...days].filter(([, mm]) => mm >= 1).map(([date, mm]) => ({ date, mm: Math.min(MAX_DAY_MM, mm) })).sort((a, b) => (a.date < b.date ? -1 : 1));
}
