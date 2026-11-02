/**
 * Status of ONE water body (lake, river stretch or sea strip) in ONE month, against that body's OWN history.
 * No DOM, no fetch. Built on the small statistics of analysis/water.ts (which stays untouched).
 *
 * Honesty rules, same as water.ts:
 *  - a value is a satellite INDEX, never a laboratory measurement, and a gap is never filled;
 *  - the output only says "usual / higher / lower than usual for this time of year" and how long that has lasted;
 *  - there is no "safe / unsafe" and no health verdict anywhere.
 */
import {
  MIN_BASELINE, classify, median, minEffect, quantile, robustZ, seasonalBaseline,
  type LakeSeries, type Metric, type MonthRecord, type Reason, type Standing,
} from "./water";

export type { Metric, Standing, Reason };
export type BodyType = "lake" | "river" | "sea";

export interface MonthRecordX extends MonthRecord {
  /** average share of the body's pixels behind the indices on the days used (0..1); only the newer series carry it */
  cov?: number | null;
}
export interface BodySeries extends LakeSeries {
  type?: BodyType;
  months: MonthRecordX[];
}

export interface Reading {
  month: string;
  rec: MonthRecordX | null;
  value: number | null;
  standing: Standing;
  z: number | null;
  /** earlier years, same time of year (month +-1): how many values */
  baselineN: number;
  median: number | null;
  p10: number | null;
  p90: number | null;
  reason: Reason | null;
}

/** One body, one metric, one month, against the body's earlier years. Never fills a gap. */
export function readingAt(series: LakeSeries, month: string, metric: Metric): Reading {
  const rec = (series.months.find((r) => r.m === month) ?? null) as MonthRecordX | null;
  const base = seasonalBaseline(series.months, month, metric);
  const stats = base.length ? { median: median(base), p10: quantile(base, 0.1), p90: quantile(base, 0.9) } : { median: null, p10: null, p90: null };
  const value = rec ? rec[metric] : null;
  const out: Reading = { month, rec, value, standing: "nema_poredenja", z: null, baselineN: base.length, ...stats, reason: null };
  if (value === null) {
    out.reason = rec ? (rec.why[metric === "ext" ? "ext" : "ndci"] ?? "nema_snimaka") : "nema_snimaka";
    return out;
  }
  if (base.length < MIN_BASELINE) return out;
  const z = robustZ(value, base);
  out.z = z;
  if (z === null) return out;
  const med = stats.median as number;
  out.standing = Math.abs(value - med) >= minEffect(metric, med) ? classify(z) : "uobicajeno";
  return out;
}

export type Direction = "gore" | "dolje" | "uobicajeno" | "nema";
export const directionOf = (s: Standing): Direction =>
  s === "vise" || s === "znatno_vise" ? "gore" : s === "nize" || s === "znatno_nize" ? "dolje" : s === "uobicajeno" ? "uobicajeno" : "nema";

/** Clear observation days behind a month value (the first ten lakes and the newer bodies store the same field). */
export const obsOf = (rec: MonthRecordX | null, metric: Metric): number => (rec ? (metric === "ext" ? rec.sceneExt : rec.sceneNdci) : 0);

export type Confidence = "dobra" | "ogranicena" | "slaba" | "nema";

export interface Run {
  /** usable months in a row (up to and including the chosen one) with the same direction, gaps are skipped, not counted */
  months: number;
  /** calendar months from the first month of the run to the chosen one, inclusive */
  span: number;
}

/** How long the same deviation has lasted up to `month`. Only meaningful for "gore" and "dolje". */
export function runLength(series: LakeSeries, month: string, metric: Metric, maxBack = 12): Run {
  const here = directionOf(readingAt(series, month, metric).standing);
  if (here !== "gore" && here !== "dolje") return { months: 0, span: 0 };
  const idx = series.months.findIndex((r) => r.m === month);
  let months = 0, first = idx;
  for (let i = idx; i >= 0 && idx - i < maxBack; i--) {
    const r = readingAt(series, series.months[i].m, metric);
    if (r.value === null) continue;
    const d = directionOf(r.standing);
    if (d === "nema") break;
    if (d !== here) break;
    months++;
    first = i;
  }
  return { months, span: idx - first + 1 };
}

export interface Status {
  reading: Reading;
  direction: Direction;
  run: Run;
  /** clear observation days behind the month value */
  obs: number;
  cov: number | null;
  confidence: Confidence;
  /** codes the text layer turns into words */
  why: Array<"malo_snimaka" | "kratka_istorija" | "mala_pokrivenost" | "uski_tok" | "bez_vrijednosti">;
}

/**
 * Confidence of the chosen month, builder's rule (provisional, waits for an expert):
 * points for clear days (3+ = 2, 2 = 1), for history (12+ earlier values = 2, 6+ = 1), for coverage (50 %+ = 2, 25 %+ = 1;
 * bodies without a coverage field count as 2). 5 or 6 points = dobra, 3 or 4 = ogranicena, less = slaba.
 * A river stretch is capped at ogranicena: 10 m pixels mix water and bank.
 */
export function statusAt(series: BodySeries, month: string, metric: Metric): Status {
  const reading = readingAt(series, month, metric);
  const type = series.type ?? "lake";
  const obs = obsOf(reading.rec, metric);
  const cov = reading.rec?.cov ?? null;
  const why: Status["why"] = [];
  if (reading.value === null) {
    return { reading, direction: "nema", run: { months: 0, span: 0 }, obs, cov, confidence: "nema", why: ["bez_vrijednosti"] };
  }
  let pts = 0;
  pts += obs >= 3 ? 2 : obs === 2 ? 1 : 0;
  if (obs < 2) why.push("malo_snimaka");
  pts += reading.baselineN >= 12 ? 2 : reading.baselineN >= MIN_BASELINE ? 1 : 0;
  if (reading.baselineN < 12) why.push("kratka_istorija");
  const c = cov === null ? 1 : cov;
  pts += c >= 0.5 ? 2 : c >= 0.25 ? 1 : 0;
  if (c < 0.25) why.push("mala_pokrivenost");
  let confidence: Confidence = pts >= 5 ? "dobra" : pts >= 3 ? "ogranicena" : "slaba";
  if (type === "river") {
    why.push("uski_tok");
    if (confidence === "dobra") confidence = "ogranicena";
  }
  return { reading, direction: directionOf(reading.standing), run: runLength(series, month, metric), obs, cov, confidence, why };
}

/** Every month "YYYY-MM" present in any series, sorted. */
export function monthsOfAll(all: LakeSeries[]): string[] {
  const set = new Set<string>();
  for (const s of all) for (const r of s.months) set.add(r.m);
  return [...set].sort();
}
