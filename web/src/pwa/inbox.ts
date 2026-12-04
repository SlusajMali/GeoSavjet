// Alert inbox for the installed app: the latest danger alerts of every saved parcel, from the same rules as the danger mails
// (mail/danger.ts hazards, mail/text.ts lines, analysis/frost thresholds), kept in localStorage with the day they were
// computed. Computed on open, never pushed: a closed app receives nothing (see docs, "what web push would need"). UI comes with task 07.
import type { KeyValue } from "../agent/history";
import type { SavedParcel } from "../data/parcels";
import { todayInPodgorica } from "../map/parcel-feed";
import { CHUNK, fetchDanger, hazards, type DangerDay, type HazardKind } from "../mail/danger";
import { dangerLines } from "../mail/text";

export const INBOX_KEY = "gs:inbox:v1";
const KINDS: HazardKind[] = ["frost", "rain", "heat", "wind"];
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export interface InboxAlert { kind: HazardKind; dates: string[]; extreme: number; lines: string[] }
/** checkedAt: ISO time of the forecast the alerts come from. An empty `alerts` list means "checked, nothing ahead". */
export interface InboxItem { parcelId: string; checkedAt: string; alerts: InboxAlert[] }
export interface Inbox { schema: 1; items: InboxItem[] }
export interface InboxDeps { danger: typeof fetchDanger; now: () => Date }

/** Pure: one item per parcel, `days[i]` is the forecast of `parcels[i]`. */
export function buildInbox(parcels: Pick<SavedParcel, "id" | "cropId">[], days: DangerDay[][], now: Date): InboxItem[] {
  return parcels.map((p, i) => ({
    parcelId: p.id,
    checkedAt: now.toISOString(),
    alerts: hazards(days[i] ?? [], p.cropId, now).map((h) => ({ kind: h.kind, dates: h.dates, extreme: h.extreme, lines: dangerLines(h, p.cropId) })),
  }));
}

function cleanItem(x: unknown): InboxItem | null {
  if (!x || typeof x !== "object") return null;
  const r = x as Record<string, unknown>;
  if (typeof r.parcelId !== "string" || typeof r.checkedAt !== "string" || Number.isNaN(Date.parse(r.checkedAt)) || !Array.isArray(r.alerts)) return null;
  const alerts: InboxAlert[] = [];
  for (const a of r.alerts as Record<string, unknown>[]) {
    if (!a || !KINDS.includes(a.kind as HazardKind) || typeof a.extreme !== "number" || !Array.isArray(a.dates) || !a.dates.length || !a.dates.every((d) => typeof d === "string" && DATE.test(d)) || !Array.isArray(a.lines) || !a.lines.every((l) => typeof l === "string")) continue;
    alerts.push({ kind: a.kind as HazardKind, dates: a.dates as string[], extreme: a.extreme, lines: a.lines as string[] });
  }
  return { parcelId: r.parcelId, checkedAt: r.checkedAt, alerts };
}

/** What is stored, for parcels that are still saved only, and without alerts whose days are all past. */
export function readInbox(storage: KeyValue | null, parcels: Pick<SavedParcel, "id">[], now: Date = new Date()): InboxItem[] {
  let raw: unknown;
  try {
    raw = JSON.parse(storage?.getItem(INBOX_KEY) ?? "null");
  } catch {
    return [];
  }
  const doc = raw as Partial<Inbox> | null;
  if (!doc || doc.schema !== 1 || !Array.isArray(doc.items)) return [];
  const today = todayInPodgorica(now);
  const known = new Set(parcels.map((p) => p.id));
  return doc.items.flatMap((x) => {
    const item = cleanItem(x);
    return item && known.has(item.parcelId) ? [{ ...item, alerts: item.alerts.filter((a) => a.dates.some((d) => d >= today)) }] : [];
  });
}

/**
 * Fetches the forecast for all saved parcels (one request per CHUNK points), rebuilds their alerts and stores them.
 * A parcel whose forecast did not arrive keeps its previous item: no answer is not the same as no danger.
 */
export async function refreshInbox(parcels: Pick<SavedParcel, "id" | "cropId" | "lon" | "lat">[], storage: KeyValue | null, deps: Partial<InboxDeps> = {}): Promise<InboxItem[]> {
  const d: InboxDeps = { danger: fetchDanger, now: () => new Date(), ...deps };
  const now = d.now();
  const prev = new Map(readInbox(storage, parcels, now).map((i) => [i.parcelId, i]));
  const fresh = new Map<string, InboxItem>();
  for (let i = 0; i < parcels.length; i += CHUNK) {
    const part = parcels.slice(i, i + CHUNK);
    const days = await d.danger(part);
    if (days) for (const item of buildInbox(part, days, now)) fresh.set(item.parcelId, item);
  }
  const items = parcels.flatMap((p) => { const x = fresh.get(p.id) ?? prev.get(p.id); return x ? [x] : []; });
  try {
    storage?.setItem(INBOX_KEY, JSON.stringify({ schema: 1, items } satisfies Inbox));
  } catch {
    // private window, blocked or full storage: the alerts are still returned for this visit
  }
  return items;
}
