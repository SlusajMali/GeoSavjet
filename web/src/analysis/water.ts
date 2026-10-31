/**
 * Monitoring kvaliteta vode: compare the latest satellite reading of a lake with the lake's OWN history.
 * All the maths of this segment lives here (no DOM, no fetch) so it can move to FastAPI later.
 *
 * Honesty rules built into the types:
 *  - Every value is a satellite INDEX (Sentinel-2), never a laboratory measurement.
 *  - A value is `null` with a reason when too few clear pixels were seen. We never fill gaps.
 *  - There is no "safe / unsafe" output. The result only says "higher / lower / usual compared with
 *    this lake's own past" and how much data stands behind it.
 *  - The baseline is the same time of the year (month +-1) in other years, because lakes change with the season.
 */

/** Why a number is missing. */
export type Reason = "nema_snimaka" | "oblaci" | "led" | "malo_piksela";

export interface MonthRecord {
  /** "YYYY-MM" */
  m: string;
  /** water extent in km2 (water share of clear pixels x reference area), or null */
  ext: number | null;
  /** water share of the reference area, 0..1, or null */
  wf: number | null;
  /** chlorophyll-a proxy, NDCI = (B5-B4)/(B5+B4) over clear water pixels in the lake core, or null */
  ndci: number | null;
  /** red reflectance (B4, 0..1) over the same pixels, turbidity proxy, or null */
  red: number | null;
  /** distinct observation days in the month with any data */
  scenes: number;
  /** days that were clear enough to use for the extent / for the indices */
  sceneExt: number;
  sceneNdci: number;
  /** clear water pixels in the core behind the indices (sum over used days) */
  px: number;
  why: { ext?: Reason; ndci?: Reason };
}

export interface LakeSeries {
  id: string;
  label: string;
  /** pixel size used for the statistics, in metres */
  scale_m: number;
  /** reference (shore + buffer) area in km2 */
  outer_km2: number;
  months: MonthRecord[];
}

export type Metric = "ext" | "ndci" | "red";
export const METRICS: Metric[] = ["ext", "ndci", "red"];

/** Compared with the lake's own history for this time of the year. */
export type Standing = "znatno_nize" | "nize" | "uobicajeno" | "vise" | "znatno_vise" | "nema_poredenja";
export type TrendDirection = "raste" | "pada" | "bez_trenda" | "nema_procjene";

export interface Trend {
  direction: TrendDirection;
  /** Kendall tau of the yearly values against the year, -1..1 */
  tau: number | null;
  /** Theil-Sen slope, change of the metric per year */
  slopePerYear: number | null;
  /** how many years went into it */
  years: number;
}

export interface MetricBreakdown {
  metric: Metric;
  /** month of the value that is compared ("YYYY-MM") */
  month: string | null;
  value: number | null;
  /** why there is no value for the latest month, if any */
  reason: Reason | null;
  standing: Standing;
  /** robust z-score against the baseline, null when no comparison */
  z: number | null;
  /** share of baseline values at or below the latest one, 0..1 */
  percentile: number | null;
  baseline: { n: number; median: number; p10: number; p90: number } | null;
  trend: Trend;
}

export type DataQuality = "dobra" | "ogranicena" | "slaba" | "nema";

export interface LakeState {
  id: string;
  label: string;
  /** latest month that has ANY usable value */
  latestMonth: string | null;
  /** the last complete month in the series (may have no value) */
  seriesEnd: string | null;
  /** months between the latest usable value and the end of the series */
  monthsStale: number;
  metrics: Record<Metric, MetricBreakdown>;
  quality: DataQuality;
  /** why quality is not "dobra" in plain codes the explain layer turns into text */
  qualityNotes: Array<"malo_snimaka" | "stari_podaci" | "led" | "oblaci" | "mala_povrsina" | "kratka_istorija">;
  /** the strongest deviation among the three metrics, in the direction that matters for each */
  attention: "nema_poredenja" | "bez_odstupanja" | "blago_odstupanje" | "izrazito_odstupanje";
}

/** Minimum number of baseline values before we compare at all. */
export const MIN_BASELINE = 6;
/** Robust z-score cut-offs: |z| >= Z_MILD is "viša/niža", |z| >= Z_STRONG is "znatno". */
export const Z_MILD = 1;
export const Z_STRONG = 2;
/**
 * Smallest difference from the baseline median that counts as a real change, whatever the z-score says:
 * extent 5 % of the median, NDCI 0.03, red reflectance 0.005. Below this the satellite noise is as large
 * as the difference (a tight history otherwise makes tiny changes look "znatno").
 */
export function minEffect(metric: Metric, baselineMedian: number): number {
  return metric === "ext" ? 0.05 * Math.abs(baselineMedian) : metric === "ndci" ? 0.03 : 0.005;
}
/** Below this reference area (km2) the water extent is too coarse to flag (forest shade, few pixels). */
export const SMALL_EXTENT_KM2 = 1;
/** Years needed for a trend, and the Mann-Kendall significance level (two-sided). */
export const MIN_TREND_YEARS = 4;
export const TREND_P = 0.1;

// ---------------------------------------------------------------- small statistics

export function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const n = s.length;
  if (n === 0) return NaN;
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
}

/** Linear-interpolated quantile, q in 0..1. */
export function quantile(xs: number[], q: number): number {
  const s = [...xs].sort((a, b) => a - b);
  if (s.length === 0) return NaN;
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}

/**
 * Robust z-score: distance from the median in units of the scaled median absolute deviation.
 * Falls back to the standard deviation when MAD is zero; returns null if there is no spread at all.
 */
export function robustZ(x: number, baseline: number[]): number | null {
  if (baseline.length === 0) return null;
  const med = median(baseline);
  const mad = median(baseline.map((b) => Math.abs(b - med))) * 1.4826;
  if (mad > 0) return (x - med) / mad;
  const mean = baseline.reduce((a, b) => a + b, 0) / baseline.length;
  const sd = Math.sqrt(baseline.reduce((a, b) => a + (b - mean) ** 2, 0) / baseline.length);
  return sd > 0 ? (x - mean) / sd : null;
}

/** Share of baseline values at or below x (0..1). */
export function percentileRank(x: number, baseline: number[]): number {
  if (baseline.length === 0) return NaN;
  const below = baseline.filter((b) => b < x).length;
  const equal = baseline.filter((b) => b === x).length;
  return (below + equal / 2) / baseline.length;
}

function normalCdf(z: number): number {
  // Abramowitz-Stegun 7.1.26 via erf
  const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(z * z) / 2);
  return z >= 0 ? 0.5 * (1 + y) : 0.5 * (1 - y);
}

/** Kendall tau and its two-sided p-value (normal approximation, no tie correction beyond the variance of ties-free data). */
export function mannKendall(ys: number[]): { tau: number; p: number } | null {
  const n = ys.length;
  if (n < 3) return null;
  let s = 0;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) s += Math.sign(ys[j] - ys[i]);
  const pairs = (n * (n - 1)) / 2;
  const varS = (n * (n - 1) * (2 * n + 5)) / 18;
  const z = s === 0 ? 0 : (s - Math.sign(s)) / Math.sqrt(varS);
  const p = 2 * (1 - normalCdf(Math.abs(z)));
  return { tau: s / pairs, p };
}

export function theilSen(xs: number[], ys: number[]): number | null {
  const slopes: number[] = [];
  for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) if (xs[j] !== xs[i]) slopes.push((ys[j] - ys[i]) / (xs[j] - xs[i]));
  return slopes.length ? median(slopes) : null;
}

// ---------------------------------------------------------------- months

function monthIndex(m: string): number {
  const [y, mo] = m.split("-").map(Number);
  return y * 12 + (mo - 1);
}

export function monthsBetween(a: string, b: string): number {
  return monthIndex(b) - monthIndex(a);
}

function calMonth(m: string): number {
  return Number(m.slice(5, 7));
}

function year(m: string): number {
  return Number(m.slice(0, 4));
}

/** True when two calendar months are the same or neighbours (December and January are neighbours). */
function nearSeason(a: number, b: number): boolean {
  const d = Math.abs(a - b);
  return Math.min(d, 12 - d) <= 1;
}

/** Values of a metric in the same season (month +-1) of EARLIER years, newest year last. */
export function seasonalBaseline(months: MonthRecord[], target: string, metric: Metric): number[] {
  const ty = year(target);
  const tm = calMonth(target);
  return months
    .filter((r) => year(r.m) < ty && nearSeason(calMonth(r.m), tm) && r[metric] !== null)
    .map((r) => r[metric] as number);
}

/** Trend of the metric over years, using the median of the usable values of each year's growing season (Jun-Sep). */
export function seasonalTrend(months: MonthRecord[], metric: Metric): Trend {
  const byYear = new Map<number, number[]>();
  for (const r of months) {
    const mo = calMonth(r.m);
    if (mo < 6 || mo > 9) continue;
    const v = r[metric];
    if (v === null) continue;
    const arr = byYear.get(year(r.m)) ?? [];
    arr.push(v);
    byYear.set(year(r.m), arr);
  }
  // a year counts only with at least two usable summer months
  const ys = [...byYear.entries()].filter(([, v]) => v.length >= 2).sort((a, b) => a[0] - b[0]);
  if (ys.length < MIN_TREND_YEARS) return { direction: "nema_procjene", tau: null, slopePerYear: null, years: ys.length };
  const years = ys.map(([y]) => y);
  const vals = ys.map(([, v]) => median(v));
  const mk = mannKendall(vals);
  const slope = theilSen(years, vals);
  if (!mk) return { direction: "nema_procjene", tau: null, slopePerYear: null, years: ys.length };
  const direction: TrendDirection = mk.p < TREND_P ? (mk.tau > 0 ? "raste" : "pada") : "bez_trenda";
  return { direction, tau: mk.tau, slopePerYear: slope, years: ys.length };
}

export function classify(z: number | null): Standing {
  if (z === null) return "nema_poredenja";
  if (z >= Z_STRONG) return "znatno_vise";
  if (z >= Z_MILD) return "vise";
  if (z <= -Z_STRONG) return "znatno_nize";
  if (z <= -Z_MILD) return "nize";
  return "uobicajeno";
}

function latestWith(months: MonthRecord[], metric: Metric): MonthRecord | null {
  for (let i = months.length - 1; i >= 0; i--) if (months[i][metric] !== null) return months[i];
  return null;
}

function breakdown(series: LakeSeries, metric: Metric): MetricBreakdown {
  const months = series.months;
  const trend = seasonalTrend(months, metric);
  const last = months[months.length - 1];
  const latest = latestWith(months, metric);
  if (!latest) {
    return { metric, month: null, value: null, reason: last?.why[metric === "ext" ? "ext" : "ndci"] ?? "nema_snimaka", standing: "nema_poredenja", z: null, percentile: null, baseline: null, trend };
  }
  const value = latest[metric] as number;
  const base = seasonalBaseline(months, latest.m, metric);
  const reason = last && last.m !== latest.m ? (last.why[metric === "ext" ? "ext" : "ndci"] ?? "nema_snimaka") : null;
  if (base.length < MIN_BASELINE) {
    return { metric, month: latest.m, value, reason, standing: "nema_poredenja", z: null, percentile: null, baseline: base.length ? { n: base.length, median: median(base), p10: quantile(base, 0.1), p90: quantile(base, 0.9) } : null, trend };
  }
  const z = robustZ(value, base);
  const med = median(base);
  const real = Math.abs(value - med) >= minEffect(metric, med);
  return {
    metric, month: latest.m, value, reason,
    standing: real ? classify(z) : z === null ? "nema_poredenja" : "uobicajeno", z, percentile: percentileRank(value, base),
    baseline: { n: base.length, median: median(base), p10: quantile(base, 0.1), p90: quantile(base, 0.9) },
    trend,
  };
}

/** Lakes smaller than this have few pixels at 20 m; their numbers jump more. */
export const SMALL_LAKE_KM2 = 0.5;

/** The latest state of one lake against its own history, with a breakdown per metric. */
export function lakeState(series: LakeSeries): LakeState {
  const months = series.months;
  const metrics = Object.fromEntries(METRICS.map((m) => [m, breakdown(series, m)])) as Record<Metric, MetricBreakdown>;
  const seriesEnd = months.length ? months[months.length - 1].m : null;
  const anyIdx = months.reduce((acc, r, i) => (r.ext !== null || r.ndci !== null || r.red !== null ? i : acc), -1);
  const latestMonth = anyIdx >= 0 ? months[anyIdx].m : null;
  const monthsStale = latestMonth && seriesEnd ? monthsBetween(latestMonth, seriesEnd) : 0;

  const notes: LakeState["qualityNotes"] = [];
  if (latestMonth === null) {
    return {
      id: series.id, label: series.label, latestMonth, seriesEnd, monthsStale, metrics, quality: "nema",
      qualityNotes: ["malo_snimaka"], attention: "nema_poredenja",
    };
  }
  const latestRec = months[anyIdx];
  if (latestRec.sceneNdci < 2) notes.push("malo_snimaka");
  if (monthsStale >= 2) notes.push("stari_podaci");
  if (months.slice(-3).some((r) => r.why.ndci === "led" || r.why.ext === "led")) notes.push("led");
  if (months.slice(-3).every((r) => r.why.ndci === "oblaci" || r.why.ndci === "nema_snimaka")) notes.push("oblaci");
  if (series.outer_km2 < SMALL_LAKE_KM2 * 2) notes.push("mala_povrsina");
  if (metrics.ndci.baseline === null || metrics.ndci.baseline.n < MIN_BASELINE) notes.push("kratka_istorija");
  const serious = notes.filter((n) => n === "malo_snimaka" || n === "stari_podaci" || n === "kratka_istorija").length;
  const quality: DataQuality = serious >= 2 || monthsStale >= 4 ? "slaba" : notes.length > 0 ? "ogranicena" : "dobra";

  // Which direction is worth flagging: more chlorophyll proxy, more turbidity, less water.
  const strengths: number[] = [];
  const dir: Record<Metric, 1 | -1> = { ndci: 1, red: 1, ext: -1 };
  for (const m of METRICS) {
    if (m === "ext" && series.outer_km2 < SMALL_EXTENT_KM2) continue;
    const b = metrics[m];
    if (b.z === null) continue;
    // a difference below the noise floor is "no deviation", whatever the z-score is
    strengths.push(b.standing === "uobicajeno" ? 0 : b.z * dir[m]);
  }
  let attention: LakeState["attention"] = "nema_poredenja";
  if (strengths.length) {
    const worst = Math.max(...strengths);
    attention = worst >= Z_STRONG ? "izrazito_odstupanje" : worst >= Z_MILD ? "blago_odstupanje" : "bez_odstupanja";
  }
  return { id: series.id, label: series.label, latestMonth, seriesEnd, monthsStale, metrics, quality, qualityNotes: notes, attention };
}

/** Month list helper for tests and for the web layer: "YYYY-MM" strictly between start and end inclusive. */
export function monthRange(start: string, end: string): string[] {
  const out: string[] = [];
  for (let i = monthIndex(start); i <= monthIndex(end); i++) out.push(`${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`);
  return out;
}
