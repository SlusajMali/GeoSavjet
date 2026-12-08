// Fixed Bosnian templates for the "Najbolja mjesta" list (best-areas mode). Nothing here is AI: the text is
// put together from the zones' rating breakdowns and compared within the list. A later Claude + RAG call can
// replace it behind the same functions.
import type { Confidence, Criterion, ZoneClass } from "../data/suitability";
import { classBand, limitingLine, limitShown, ratingRows } from "./classes";
import { formatArea, scoreBand, type FactorRow } from "./templates";

export interface TopPlaceInput {
  areaM2: number;
  meanScore: number;
  confidence: Confidence | null;
  /** where the marker stands; lets a place without a clear lead say where it lies from place 1 */
  anchor?: [lon: number, lat: number];
  /** class of the zone (its band is shown), limiting criterion id (null = none) and rating means 0..100 (null when the zone is not listed) */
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

/** What only this place has within the list: the biggest area, the highest score, or a clear lead on one factor. */
function standout(k: number, items: TopPlaceInput[], rows: FactorRow[][]): string | null {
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
  if (best) return `Najbolje na listi: ${lower(best.row.label)} (${pct(best.row.value)}).`;
  return k === 0 ? "Najbolji spoj ocjene i veličine na listi." : null;
}

/**
 * Texts for the whole list at once, so no two places read the same: place 1 says why it leads; every other place
 * says where it lies from place 1 (straight line), what it does best, when it does something best, and what limits it.
 */
export function topPlaceTexts(items: TopPlaceInput[], criteria?: Criterion[]): TopPlaceText[] {
  const rows = items.map((i) => (i.ratings ? ratingRows(i.ratings, criteria) : []));
  return items.map((i, k) => {
    const parts: string[] = [];
    const a = items[0].anchor, b = i.anchor;
    if (k > 0 && a && b) parts.push(`Leži ${whereFrom(a, b)}, vazdušnom linijom.`);
    const lead = standout(k, items, rows);
    if (lead) parts.push(lead);
    // the build names the limiting factor of the zone; no line when nothing limits
    const limit = limitShown({ class: i.cls ?? undefined, limiting: i.limiting, rating_means: i.ratings ?? undefined }) ? limitingLine(criteria, i.limiting) : null;
    if (limit) parts.push(limit);
    return { meta: metaLine(i), why: parts.join(" ") };
  });
}

/** One place on its own (no comparison with a list). */
export function topPlaceText(i: TopPlaceInput, criteria?: Criterion[]): TopPlaceText {
  return topPlaceTexts([i], criteria)[0];
}
