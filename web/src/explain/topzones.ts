// Fixed Bosnian templates for the "Najbolja mjesta" list (best-areas mode). Nothing here is AI: the text is
// put together from the zones' factor breakdowns and compared within the list. A later Claude + RAG call can
// replace it behind the same functions.
import type { Confidence, Criterion, ZoneClass } from "../data/suitability";
import { classBand, limitingLine, limitShown, ratingRows } from "./classes";
import { factorRows, formatArea, scoreBand, type FactorRow } from "./templates";

export interface TopPlaceInput {
  areaM2: number;
  meanScore: number;
  /** factor means of the zone as the Python build listed it; null when it is not among the listed zones */
  factors: Record<string, number | null> | null;
  confidence: Confidence | null;
  /** where the marker stands; lets a place without a clear lead say where it lies from place 1 */
  anchor?: [lon: number, lat: number];
  /** model v2: class of the zone (its band is shown), limiting criterion id (null = none) and rating means 0..100 */
  cls?: ZoneClass | null;
  limiting?: string | null;
  ratings?: Record<string, number | null> | null;
}

export interface TopPlaceText {
  /** short data line under the number, e.g. "12 ha · ocjena 84 · pouzdanost visoka" */
  meta: string;
  /** one or two sentences: what sets the place apart in the list, its strongest factors and its weakest one */
  why: string;
}

/** "Najbolji / Najbolja / Najbolje" agrees with the factor name (masculine, feminine, neuter or plural). */
const BEST: Record<string, string> = {
  elevation: "Najbolja", slope: "Najbolji", cold: "Najbolje", warmth: "Najbolja",
  precip: "Najbolje", humidity: "Najbolja", aspect: "Najbolja", ndvi: "Najbolje",
  frost: "Najbolja", chill: "Najbolje", gdd: "Najbolja", soil: "Najbolja",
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
  return [formatArea(i.areaM2), (i.cls ? classBand(i.cls) : null) ?? scoreBand(i.meanScore), ...(i.confidence ? [`pouzdanost ${i.confidence}`] : [])].join(" · ");
}

/** strongest factors and the weakest one, in one sentence; "all good" when no factor falls below "dobro" */
function body(rows: FactorRow[]): { text: string; allGood: boolean } {
  const sorted = [...rows].sort((a, b) => b.value - a.value);
  const strong = sorted.filter((r) => r.level === "dobro").slice(0, 2).map((r) => lower(r.label));
  const weakest = sorted[sorted.length - 1];
  const weak = `${lower(weakest.label)} (${weakest.level})`;
  if (weakest.level === "dobro") {
    const text = strong.length === 2 ? `Svi faktori su u rasponu „dobro“, najjači su ${strong[0]} i ${strong[1]}.` : `Svi faktori su u rasponu „dobro“, najjači je ${strong[0]}.`;
    return { text, allGood: true };
  }
  if (strong.length === 2) return { text: `Ističu se ${strong[0]} i ${strong[1]}, slabija strana je ${weak}.`, allGood: false };
  if (strong.length === 1) return { text: `Ističe se ${strong[0]}, slabija strana je ${weak}.`, allGood: false };
  return { text: `Nijedan faktor nije u rasponu „dobro“: najjači je ${lower(sorted[0].label)}, najslabiji ${weak}.`, allGood: false };
}

/** What only this place has within the list: the biggest area, the highest score, or a clear lead on one factor. */
function standout(k: number, items: TopPlaceInput[], rows: FactorRow[][], v2 = false): string | null {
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
  if (best && v2) return `Najbolje na listi: ${lower(best.row.label)} (${pct(best.row.value)}).`;
  if (best) return `${BEST[best.row.key] ?? "Najbolje"} ${lower(best.row.label)} od svih mjesta na listi (${pct(best.row.value)}).`;
  return k === 0 ? "Najbolji spoj ocjene i veličine na listi." : null;
}

/**
 * Texts for the whole list at once, so no two places read the same: place 1 says why it leads; every other place
 * says where it lies from place 1 (straight line) and what it does best, when it does something best. The factor
 * sentence is left out when an earlier place already said the same, and "Svi faktori su u rasponu dobro" is said once.
 */
export function topPlaceTexts(items: TopPlaceInput[], criteria?: Criterion[]): TopPlaceText[] {
  const v2 = items.some((i) => i.cls);
  const rows = items.map((i) => (i.ratings ? ratingRows(i.ratings, criteria) : i.factors ? factorRows(i.factors) : []));
  const said = new Set<string>();
  let allGoodSaid = false;
  return items.map((i, k) => {
    const parts: string[] = [];
    const a = items[0].anchor, b = i.anchor;
    if (k > 0 && a && b) parts.push(`Leži ${whereFrom(a, b)} (vazdušna udaljenost).`);
    const lead = standout(k, items, rows, v2);
    if (lead) parts.push(lead);
    if (v2) {
      // model v2: the build names the limiting factor of the zone; no line when nothing limits
      const limit = limitShown({ class: i.cls ?? undefined, limiting: i.limiting, rating_means: i.ratings ?? undefined }) ? limitingLine(criteria, i.limiting) : null;
      if (limit) parts.push(limit);
    } else if (rows[k].length) {
      const f = body(rows[k]);
      if (!said.has(f.text) && !(f.allGood && allGoodSaid)) parts.push(f.text);
      said.add(f.text);
      allGoodSaid ||= f.allGood;
    } else {
      parts.push(said.has("none") ? "Ni za ovo mjesto nemamo raspis po faktorima." : "Raspis po faktorima postoji samo za prvih 1500 područja na listi, pa ga za ovo mjesto nemamo.");
      said.add("none");
    }
    return { meta: metaLine(i), why: parts.join(" ") };
  });
}

/** One place on its own (no comparison with a list). */
export function topPlaceText(i: TopPlaceInput, criteria?: Criterion[]): TopPlaceText {
  return topPlaceTexts([i], criteria)[0];
}
