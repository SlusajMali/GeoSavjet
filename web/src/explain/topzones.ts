// Fixed Bosnian templates for the "Najbolja mjesta" list (best-areas mode). Nothing here is AI: the text is
// put together from the zones' factor breakdowns and compared within the list. A later Claude + RAG call can
// replace it behind the same functions.
import type { Confidence } from "../data/suitability";
import { factorRows, formatArea, type FactorRow } from "./templates";

export interface TopPlaceInput {
  areaM2: number;
  meanScore: number;
  /** factor means of the zone as the Python build listed it; null when it is not among the listed zones */
  factors: Record<string, number | null> | null;
  confidence: Confidence | null;
  /** where the marker stands; lets a place without a clear lead say where it lies from place 1 */
  anchor?: [lon: number, lat: number];
}

export interface TopPlaceText {
  /** short data line under the number, e.g. "12 ha · ocjena 84 · pouzdanost visoka" */
  meta: string;
  /** one or two sentences: what sets the place apart in the list, its strongest factors and its weakest one */
  why: string;
}

/** "Najbolji / Najbolja / Najbolje" agrees with the factor name (masculine, feminine, neuter or plural). */
const BEST: Record<string, string> = {
  elevation: "Najbolja", slope: "Najbolji", landcover: "Najbolja", cold: "Najbolje", warmth: "Najbolja",
  precip: "Najbolje", humidity: "Najbolja", aspect: "Najbolja", ndvi: "Najbolje",
};
/** a factor counts as "best in the list" only with at least this lead over every other listed place */
const MIN_LEAD = 0.02;

const DIRECTIONS = ["sjeverno", "sjeveroistočno", "istočno", "jugoistočno", "južno", "jugozapadno", "zapadno", "sjeverozapadno"];

/** "3,4 km južno od mjesta 1": straight-line distance and one of eight directions (good enough at this scale) */
export function whereFrom(from: [number, number], to: [number, number], fromRank = 1): string {
  const kx = 111.32 * Math.cos(((from[1] + to[1]) / 2) * (Math.PI / 180));
  const dx = (to[0] - from[0]) * kx;
  const dy = (to[1] - from[1]) * 110.57;
  const km = Math.hypot(dx, dy);
  const dir = DIRECTIONS[Math.round(((Math.atan2(dx, dy) * 180) / Math.PI + 360) / 45) % 8];
  const dist = km < 10 ? (Math.round(km * 10) / 10).toString().replace(".", ",") : String(Math.round(km));
  return `${dist} km ${dir} od mjesta ${fromRank}`;
}

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const pct = (v: number) => `${Math.round(v * 100)}%`;

function metaLine(i: TopPlaceInput): string {
  return [formatArea(i.areaM2), `ocjena ${Math.round(i.meanScore)}`, ...(i.confidence ? [`pouzdanost ${i.confidence}`] : [])].join(" · ");
}

/** strongest factors and the weakest one, in one sentence */
function body(rows: FactorRow[]): string {
  const sorted = [...rows].sort((a, b) => b.value - a.value);
  const strong = sorted.filter((r) => r.level === "dobro").slice(0, 2).map((r) => lower(r.label));
  const weakest = sorted[sorted.length - 1];
  const weak = `${lower(weakest.label)} (${weakest.level})`;
  if (weakest.level === "dobro") {
    return strong.length === 2 ? `Svi faktori su u rasponu „dobro“, najjači su ${strong[0]} i ${strong[1]}.` : `Svi faktori su u rasponu „dobro“, najjači je ${strong[0]}.`;
  }
  if (strong.length === 2) return `Ističu se ${strong[0]} i ${strong[1]}, slabija strana je ${weak}.`;
  if (strong.length === 1) return `Ističe se ${strong[0]}, slabija strana je ${weak}.`;
  return `Nijedan faktor nije u rasponu „dobro“: najjači je ${lower(sorted[0].label)}, najslabiji ${weak}.`;
}

/** What only this place has within the list: the biggest area, the highest score, or a clear lead on one factor. */
function lead(k: number, items: TopPlaceInput[], rows: FactorRow[][]): string | null {
  if (items.length < 2) return null;
  const biggest = items.every((o, j) => j === k || o.areaM2 < items[k].areaM2);
  const highest = items.every((o, j) => j === k || Math.round(o.meanScore) < Math.round(items[k].meanScore));
  if (biggest && highest) return "Najveće područje i najviša ocjena na listi.";
  if (biggest) return "Najveće područje na listi.";
  if (highest) return "Najviša prosječna ocjena na listi.";
  let best: { row: FactorRow; margin: number } | null = null;
  for (const row of rows[k]) {
    const others = rows.flatMap((r, j) => (j === k ? [] : r.filter((o) => o.key === row.key).map((o) => o.value)));
    if (!others.length) continue;
    const margin = row.value - Math.max(...others);
    if (margin >= MIN_LEAD && (!best || margin > best.margin)) best = { row, margin };
  }
  if (best) return `${BEST[best.row.key] ?? "Najbolje"} ${lower(best.row.label)} od svih mjesta na listi (${pct(best.row.value)}).`;
  // nothing stands out: at least say where it lies, so the reader can tell the places apart
  const a = items[0].anchor, b = items[k].anchor;
  return k > 0 && a && b ? `Leži ${whereFrom(a, b)} (vazdušna udaljenost).` : null;
}

/** Texts for the whole list at once, so each place can say what sets it apart from the others. */
export function topPlaceTexts(items: TopPlaceInput[]): TopPlaceText[] {
  const rows = items.map((i) => (i.factors ? factorRows(i.factors) : []));
  return items.map((i, k) => {
    const first = lead(k, items, rows);
    const second = rows[k].length
      ? body(rows[k])
      : "Raspis po faktorima postoji samo za 100 najvećih područja, pa ga za ovo mjesto nemamo.";
    return { meta: metaLine(i), why: first ? `${first} ${second}` : second };
  });
}

/** One place on its own (no comparison with a list). */
export function topPlaceText(i: TopPlaceInput): TopPlaceText {
  return topPlaceTexts([i])[0];
}
