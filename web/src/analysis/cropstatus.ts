// Crop status from Sentinel-2: NDVI, NDRE, NDMI per pixel, parcel median, zones relative to the parcel's own median, drought sign.
// Formulas and thresholds: docs/superpowers/specs/2026-11-20-parcel-satellite-design.md. Pure, no network.
import { CLEAR_SCL } from "./ndvi";

/** privremeno, čeka potvrdu agronoma */
export const STATUS_PARAMS = {
  /** L2A processing baseline 04.00+ (from 2022-01-25) adds 1000 to every DN; the feed only reads the last 24 months. */
  DN_OFFSET: 1000,
  MIN_CLEAR_SHARE: 0.8,
  ZONE_DELTA: 0.05,
  MIN_ZONE_PIXELS: 12,
  /** A weak or strong side counts only with at least this share of the drawn cells and at least MIN_SIDE_CELLS of them. */
  MIN_SIDE_SHARE: 0.05,
  MIN_SIDE_CELLS: 6,
  DROUGHT_NDMI_DROP: 0.1,
  DROUGHT_BALANCE_MM: -40,
  DROUGHT_FIRST_MONTH: 4,
  DROUGHT_LAST_MONTH: 10,
} as const;

// float32 noise must not push a pixel exactly at the threshold over it
const EPS = 1e-6;
// band order of the bbox request: B04, B05, B08, B8A, B11, SCL, mask
const [B04, B05, B08, B8A, B11, SCL, MASK] = [0, 1, 2, 3, 4, 5, 6];

const nd = (a: number, b: number): number => {
  const s = a + b;
  return s > 0 ? Math.max(-1, Math.min(1, (a - b) / s)) : NaN;
};

export function indices(dn: Uint16Array, shape: number[]): { ndvi: Float32Array; ndre: Float32Array; ndmi: Float32Array; clear: Uint8Array } {
  const n = shape[1] * shape[2];
  const ndvi = new Float32Array(n).fill(NaN), ndre = new Float32Array(n).fill(NaN), ndmi = new Float32Array(n).fill(NaN);
  const clear = new Uint8Array(n);
  const off = STATUS_PARAMS.DN_OFFSET;
  for (let i = 0; i < n; i++) {
    const at = (b: number) => dn[b * n + i];
    if (!CLEAR_SCL.has(at(SCL)) || at(MASK) === 0) continue;
    if ([B04, B05, B08, B8A, B11].some((b) => at(b) < off)) continue; // 0 is nodata, below the offset is not a valid reflectance
    const v = nd(at(B08) - off, at(B04) - off), re = nd(at(B8A) - off, at(B05) - off), mo = nd(at(B8A) - off, at(B11) - off);
    if (Number.isNaN(v) || Number.isNaN(re) || Number.isNaN(mo)) continue;
    ndvi[i] = v; ndre[i] = re; ndmi[i] = mo; clear[i] = 1;
  }
  return { ndvi, ndre, ndmi, clear };
}

/** Median of clear parcel pixels, or null when under 80 % of the parcel's pixels are clear. */
export function parcelMedian(values: Float32Array, clear: Uint8Array, inside: Uint8Array): number | null {
  let total = 0;
  const ok: number[] = [];
  for (let i = 0; i < inside.length; i++) {
    if (!inside[i]) continue;
    total++;
    if (clear[i] && Number.isFinite(values[i])) ok.push(values[i]);
  }
  if (!total || ok.length < total * STATUS_PARAMS.MIN_CLEAR_SHARE - 1e-9) return null;
  ok.sort((a, b) => a - b);
  const m = ok.length >> 1;
  return ok.length % 2 ? ok[m] : (ok[m - 1] + ok[m]) / 2;
}

/** cls per pixel: 0 outside or no data, 1 slabije, 2 kao prosjek, 3 jače. */
export function zoneClasses(values: Float32Array, inside: Uint8Array, median: number): { cls: Uint8Array; uniform: boolean; tooSmall: boolean } {
  const cls = new Uint8Array(inside.length);
  let count = 0;
  for (let i = 0; i < inside.length; i++) if (inside[i]) count++;
  if (count < STATUS_PARAMS.MIN_ZONE_PIXELS) return { cls, uniform: false, tooSmall: true };
  const d = STATUS_PARAMS.ZONE_DELTA;
  let spread = false;
  for (let i = 0; i < inside.length; i++) {
    if (!inside[i] || !Number.isFinite(values[i])) continue;
    const diff = values[i] - median;
    cls[i] = diff < -d - EPS ? 1 : diff > d + EPS ? 3 : 2;
    if (cls[i] !== 2) spread = true;
  }
  return { cls, uniform: !spread, tooSmall: false };
}

/** Both: NDMI at least 0.10 below the same half-month a year ago and 30-day rain minus ET0 below -40 mm; April to October. */
export function droughtSign(ndmiNow: number, ndmiYearAgo: number, rainMinusEt0_30d: number, month: number): boolean {
  const p = STATUS_PARAMS;
  if (month < p.DROUGHT_FIRST_MONTH || month > p.DROUGHT_LAST_MONTH) return false;
  return ndmiNow <= ndmiYearAgo - p.DROUGHT_NDMI_DROP + EPS && rainMinusEt0_30d < p.DROUGHT_BALANCE_MM;
}

/** Ray casting; the ring is [lon, lat] corners, not closed. */
export function pointInPolygon(lon: number, lat: number, p: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i], [xj, yj] = p[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Zone classes kept only where the whole 20 m square lies inside the outline (all four corners in, no outline corner inside the square). Row 0 is the north edge. */
export function fullCells(cls: Uint8Array, w: number, h: number, bbox: [number, number, number, number], poly: [number, number][]): Uint8Array {
  const out = new Uint8Array(cls.length);
  const dx = bbox[2] - bbox[0], dy = bbox[3] - bbox[1];
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
    if (!cls[r * w + c]) continue;
    const x0 = bbox[0] + (c / w) * dx, x1 = bbox[0] + ((c + 1) / w) * dx, y1 = bbox[3] - (r / h) * dy, y0 = bbox[3] - ((r + 1) / h) * dy;
    const corners = pointInPolygon(x0, y0, poly) && pointInPolygon(x1, y0, poly) && pointInPolygon(x0, y1, poly) && pointInPolygon(x1, y1, poly);
    if (corners && !poly.some(([x, y]) => x > x0 && x < x1 && y > y0 && y < y1)) out[r * w + c] = cls[r * w + c];
  }
  return out;
}

export type Compass = "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "nw";
const COMPASS: Compass[] = ["e", "ne", "n", "nw", "w", "sw", "s", "se"];

/** Which side of the parcel each class sits on: centroid of the class against the centroid of all drawn cells; null when it is spread out or too small to count (`real` false). */
export function zoneSides(cls: Uint8Array, w: number, h: number): { weak: Compass | null; strong: Compass | null; nWeak: number; nStrong: number; weakReal: boolean; strongReal: boolean } {
  let n = 0, sx = 0, sy = 0;
  const per = [0, 1, 2, 3].map(() => ({ n: 0, x: 0, y: 0 }));
  for (let i = 0; i < cls.length; i++) {
    if (!cls[i]) continue;
    const x = (i % w) + 0.5, y = h - (Math.floor(i / w) + 0.5); // y grows north
    n++; sx += x; sy += y;
    const p = per[cls[i]]; p.n++; p.x += x; p.y += y;
  }
  const real = (k: number) => per[k].n >= Math.max(STATUS_PARAMS.MIN_SIDE_CELLS, STATUS_PARAMS.MIN_SIDE_SHARE * n);
  const side = (k: number): Compass | null => {
    const p = per[k];
    if (!real(k)) return null;
    const dx = p.x / p.n - sx / n, dy = p.y / p.n - sy / n;
    if (Math.hypot(dx, dy) < 0.12 * Math.max(w, h)) return null;
    return COMPASS[Math.round((Math.atan2(dy, dx) / (Math.PI / 4) + 8) % 8) % 8];
  };
  return { weak: side(1), strong: side(3), nWeak: per[1].n, nStrong: per[3].n, weakReal: real(1), strongReal: real(3) };
}

/** NDVI medians as day offsets: `now` is the last 12 months, `before` the 12 months earlier shifted forward a year; x is days before `today`. */
export function seriesYears(series: { date: string; ndvi: number | null }[], today: Date): { now: { x: number; v: number }[]; before: { x: number; v: number }[] } {
  const out = { now: [] as { x: number; v: number }[], before: [] as { x: number; v: number }[] };
  for (const s of series) {
    if (s.ndvi === null) continue;
    const age = Math.round((today.getTime() - Date.parse(s.date)) / 86_400_000);
    if (age >= 0 && age <= 365) out.now.push({ x: age, v: s.ndvi });
    else if (age > 365 && age <= 730) out.before.push({ x: age - 365, v: s.ndvi });
  }
  return out;
}

/** Newest NDVI median and the one closest to the same day a year earlier (within 15 days), or null for the second. */
export function againstLastYear(series: { date: string; ndvi: number | null }[]): { date: string; now: number; before: number | null } | null {
  const ok = series.filter((s) => s.ndvi !== null);
  const last = ok[ok.length - 1];
  if (!last) return null;
  const target = Date.parse(last.date) - 365 * 86_400_000;
  const near = ok.map((s) => ({ s, d: Math.abs(Date.parse(s.date) - target) })).filter((x) => x.d <= 15 * 86_400_000).sort((a, b) => a.d - b.d)[0];
  return { date: last.date, now: last.ndvi as number, before: near ? (near.s.ndvi as number) : null };
}

// ---- "Gdje saditi": the same 20 m cells over several growing seasons (April to October)

/** One season of the parcel: per-cell NDVI median over that season's counted scenes (NaN = fewer than MIN_SEASON_VALUES clear reads). */
export interface SeasonLayer { year: string; scenes: number; first: string; last: string; ndvi: Float32Array }
export interface SeasonGrid { width: number; height: number; bbox: [number, number, number, number]; inside: Uint8Array; years: SeasonLayer[] }

/** privremeno, čeka potvrdu agronoma */
export const SEASON_PARAMS = { FIRST_MONTH: 4, LAST_MONTH: 10, MIN_SEASON_VALUES: 3, MIN_SEASON_SCENES: 3, SEASONS: 3, BEST_Q: 0.75, WEAK_Q: 0.25 } as const;

const medianOf = (a: number[]): number => {
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const quantile = (sorted: number[], p: number): number => sorted[Math.floor(p * (sorted.length - 1))];

/** Per-cell season medians from counted scenes (NDVI with NaN where not clear); keeps the newest SEASONS seasons with enough scenes, oldest first. */
export function seasonLayers(scenes: { date: string; ndvi: Float32Array }[], n: number): SeasonLayer[] {
  const by = new Map<string, { date: string; ndvi: Float32Array }[]>();
  for (const s of scenes) {
    const m = Number(s.date.slice(5, 7));
    if (m < SEASON_PARAMS.FIRST_MONTH || m > SEASON_PARAMS.LAST_MONTH) continue;
    const y = s.date.slice(0, 4);
    by.set(y, [...(by.get(y) ?? []), s]);
  }
  const years = [...by.keys()].filter((y) => by.get(y)!.length >= SEASON_PARAMS.MIN_SEASON_SCENES).sort().slice(-SEASON_PARAMS.SEASONS);
  return years.map((year) => {
    const list = by.get(year)!.sort((a, b) => a.date.localeCompare(b.date));
    const ndvi = new Float32Array(n).fill(NaN);
    for (let i = 0; i < n; i++) {
      const v: number[] = [];
      for (const s of list) if (Number.isFinite(s.ndvi[i])) v.push(s.ndvi[i]);
      if (v.length >= SEASON_PARAMS.MIN_SEASON_VALUES) ndvi[i] = medianOf(v);
    }
    return { year, scenes: list.length, first: list[0].date, last: list[list.length - 1].date, ndvi };
  });
}

export interface PlantingView {
  years: string[];
  /** Cells inside the outline with a value in every season. */
  cells: number[];
  /** Mean over the seasons per cell (NaN outside `cells`). */
  mean: Float32Array;
  /** Top quarter of the parcel in every season, bottom quarter in every season. */
  best: number[]; weak: number[];
  median: Record<string, number>; bestMedian: Record<string, number | null>; weakMedian: Record<string, number | null>;
  bestSide: Compass | null; weakSide: Compass | null;
}

/** Where the parcel was greenest season after season. null with fewer than 2 seasons or fewer than MIN_ZONE_PIXELS cells. Pure. */
export function plantingView(g: SeasonGrid): PlantingView | null {
  if (g.years.length < 2) return null;
  const cells: number[] = [];
  for (let i = 0; i < g.inside.length; i++) if (g.inside[i] && g.years.every((y) => Number.isFinite(y.ndvi[i]))) cells.push(i);
  if (cells.length < STATUS_PARAMS.MIN_ZONE_PIXELS) return null;
  const median: Record<string, number> = {}, hi: Record<string, number> = {}, lo: Record<string, number> = {};
  for (const y of g.years) {
    const s = cells.map((i) => y.ndvi[i]).sort((a, b) => a - b);
    median[y.year] = medianOf(s); hi[y.year] = quantile(s, SEASON_PARAMS.BEST_Q); lo[y.year] = quantile(s, SEASON_PARAMS.WEAK_Q);
  }
  const best = cells.filter((i) => g.years.every((y) => y.ndvi[i] >= hi[y.year] - EPS));
  const weak = cells.filter((i) => g.years.every((y) => y.ndvi[i] <= lo[y.year] + EPS));
  const mean = new Float32Array(g.inside.length).fill(NaN);
  for (const i of cells) mean[i] = g.years.reduce((s, y) => s + y.ndvi[i], 0) / g.years.length;
  const of = (set: number[]) => Object.fromEntries(g.years.map((y) => [y.year, set.length ? medianOf(set.map((i) => y.ndvi[i])) : null]));
  const cls = new Uint8Array(g.inside.length);
  for (const i of cells) cls[i] = 2;
  for (const i of weak) cls[i] = 1;
  for (const i of best) cls[i] = 3;
  const sides = zoneSides(cls, g.width, g.height);
  return { years: g.years.map((y) => y.year), cells, mean, best, weak, median, bestMedian: of(best), weakMedian: of(weak), bestSide: sides.strong, weakSide: sides.weak };
}
