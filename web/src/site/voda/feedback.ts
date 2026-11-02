// "Javi opažanje": a visitor notes what they saw at a water body. DEMO: there is no server yet, so observations stay only in this
// browser (localStorage) and can be copied or sent by e-mail as plain text. No personal data is asked for.

export const CATEGORIES = [
  { id: "boja", label: "boja vode" },
  { id: "miris", label: "miris" },
  { id: "pjena", label: "pjena ili ulje na površini" },
  { id: "otpad", label: "otpad" },
  { id: "ribe", label: "uginule ribe" },
  { id: "alge", label: "zelenilo ili alge" },
  { id: "drugo", label: "drugo" },
] as const;
export type CategoryId = (typeof CATEGORIES)[number]["id"] | "";

export interface Observation {
  id: string;
  body: string;
  bodyLabel: string;
  /** "YYYY-MM" */
  month: string;
  category: CategoryId;
  text: string;
  /** ISO time the note was written in the browser */
  at: string;
}

const KEY = "voda:observations:v1";
export const MAX_TEXT = 600;

export function makeObservation(f: { body: string; bodyLabel: string; month: string; category: CategoryId; text: string }, now = new Date()): Observation | { error: string } {
  const text = f.text.trim().replace(/\s+/g, " ").slice(0, MAX_TEXT);
  if (!f.body) return { error: "Izaberite vodu na koju se opažanje odnosi." };
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(f.month)) return { error: "Izaberite mjesec opažanja." };
  if (text.length < 3) return { error: "Napišite bar nekoliko riječi o tome šta ste vidjeli." };
  return { id: `${now.getTime().toString(36)}${Math.random().toString(36).slice(2, 6)}`, body: f.body, bodyLabel: f.bodyLabel, month: f.month, category: f.category, text, at: now.toISOString() };
}

export function loadObservations(): Observation[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? (v as Observation[]).filter((o) => o && typeof o.text === "string" && typeof o.body === "string") : [];
  } catch {
    return [];
  }
}
/** Returns false when the browser would not store it (private window, blocked or full storage). */
export function saveObservations(list: Observation[]): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

const MONTHS = ["januar", "februar", "mart", "april", "maj", "jun", "jul", "august", "septembar", "oktobar", "novembar", "decembar"];
const monthLabel = (m: string) => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}.`;

/** Plain text for copying or mailing. */
export function exportText(list: Observation[]): string {
  if (!list.length) return "";
  const head = `GeoSavjet, Monitoring kvaliteta vode: opažanja posjetilaca (DEMO, bez servera; nisu laboratorijski nalaz i nisu provjerena).`;
  const lines = list.map((o, i) => {
    const cat = CATEGORIES.find((c) => c.id === o.category)?.label;
    return `${i + 1}. ${o.bodyLabel}, ${monthLabel(o.month)}${cat ? `, ${cat}` : ""}\n   ${o.text}\n   (zapisano ${o.at.slice(0, 10)})`;
  });
  return `${head}\n\n${lines.join("\n\n")}\n`;
}

export function mailtoHref(list: Observation[]): string {
  const body = exportText(list);
  return `mailto:?subject=${encodeURIComponent("GeoSavjet: opažanja o vodi")}&body=${encodeURIComponent(body.slice(0, 1800))}`;
}
