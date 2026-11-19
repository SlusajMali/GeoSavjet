// Varieties for a zone, from web/public/data/varieties.json (written by data-prep/scripts/27_export_varieties.py from
// the sourced knowledge base data-prep/config/varieties.json). Fixed rules and templates, nothing here is AI, and
// nothing is added that the table does not say. Two kinds of facts stay apart:
//   "preporuka iz izvora": a sourced need (winter chill) compared with the zone's own value;
//   "zabilježeno u Crnoj Gori": a source records the variety growing here, which says nothing about this exact zone.

export interface SourcedFact<T> { value: T; source: string; confidence: "izvor" | "procjena" }
export interface VarietyRow {
  name: string;
  origin: string;
  /** where a source records it in Montenegro */
  mne: SourcedFact<string> | null;
  /** winter chill need in Chill Portions (Dynamic model), [low, high] */
  chill: SourcedFact<[number, number]> | null;
}
export interface SourceInfo { title: string; publisher: string; year: number | null; url: string }
export interface VarietyTable {
  labels: Record<string, string>;
  crops: Record<string, VarietyRow[]>;
  sources: Record<string, SourceInfo>;
}

export type ChillFit = "dovoljno" | "na granici" | "premalo";
export interface ChillLine { name: string; need: [number, number]; fit: ChillFit; source: string; recorded: boolean }
export interface RecordedGroup { where: string; names: string[]; source: string }
export interface VarietyNotes { chill: ChillLine[]; recorded: RecordedGroup[] }

/** zone value reached in 9 of 10 winters against the variety's need: enough above the high end, borderline inside the range */
export function chillFit(zoneCp: number, need: [number, number]): ChillFit {
  if (zoneCp >= need[1]) return "dovoljno";
  return zoneCp >= need[0] ? "na granici" : "premalo";
}

const FIT_ORDER: Record<ChillFit, number> = { dovoljno: 0, "na granici": 1, premalo: 2 };

/**
 * The variety notes for one crop and zone. Chill lines are ranked best fit first (then recorded in Montenegro, then by
 * name) and need the zone's chill value; without it there are no chill lines. Varieties recorded in Montenegro are
 * grouped by the place and source the source gives.
 */
export function varietyNotes(table: VarietyTable, cropId: string, zoneChillCp: number | null | undefined): VarietyNotes {
  const rows = table.crops[cropId] ?? [];
  const chill: ChillLine[] = [];
  if (zoneChillCp != null && Number.isFinite(zoneChillCp)) {
    for (const r of rows) {
      if (!r.chill) continue;
      chill.push({ name: r.name, need: r.chill.value, fit: chillFit(zoneChillCp, r.chill.value), source: r.chill.source, recorded: !!r.mne });
    }
    chill.sort((a, b) => FIT_ORDER[a.fit] - FIT_ORDER[b.fit] || Number(b.recorded) - Number(a.recorded) || a.name.localeCompare(b.name, "bs"));
  }
  const groups = new Map<string, RecordedGroup>();
  for (const r of rows) {
    if (!r.mne) continue;
    const key = `${r.mne.value}\u0000${r.mne.source}`;
    if (!groups.has(key)) groups.set(key, { where: r.mne.value, names: [], source: r.mne.source });
    groups.get(key)!.names.push(r.name);
  }
  return { chill, recorded: [...groups.values()] };
}

const cp = (need: [number, number]) => (need[0] === need[1] ? `oko ${need[0]}` : `${need[0]} do ${need[1]}`);

/** "Gala traži 50 do 55 jedinica zimskog hlađenja; ovo područje ih u 9 od 10 zima dobije oko 62, dovoljno." */
export function chillText(l: ChillLine, zoneCp: number): string {
  const end = l.fit === "dovoljno" ? "dovoljno" : l.fit === "na granici" ? "na granici potrebnog" : "manje od potrebnog";
  return `${l.name} traži ${cp(l.need)} jedinica zimskog hlađenja (Chill Portions); ovo područje ih u 9 od 10 zima dobije oko ${Math.round(zoneCp)}, ${end}.`;
}

/** "Šebek, Acta Sci. Pol. ... 2016" style short citation from the source table */
export function citation(s: SourceInfo | undefined): string {
  if (!s) return "izvor nije naveden";
  return s.year && !s.publisher.includes(String(s.year)) ? `${s.publisher}, ${s.year}` : s.publisher;
}

export const VARIETY_NOTE =
  "Spisak sadrži samo sorte za koje imamo izvor, pa nije potpun i nije preporuka rasadnika. Da li sorta odgovara ovom mjestu možemo reći samo kad izvor daje njenu potrebu za zimskim hlađenjem.";

/** crop id from the label the popup shows ("Šljiva" -> "sljiva") */
export function cropIdByLabel(table: VarietyTable, label: string): string | undefined {
  return Object.entries(table.labels).find(([, l]) => l === label)?.[0];
}
