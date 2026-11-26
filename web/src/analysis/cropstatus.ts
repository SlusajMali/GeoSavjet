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
  DROUGHT_NDMI_DROP: 0.1,
  DROUGHT_BALANCE_MM: -40,
  DROUGHT_FIRST_MONTH: 4,
  DROUGHT_LAST_MONTH: 10,
} as const;

export const STATUS_SOURCES: Record<keyof typeof STATUS_PARAMS | "NDVI" | "NDRE" | "NDMI", string> = {
  DN_OFFSET: "ESA Sentinel-2 L2A processing baseline 04.00 note; privremeno, čeka potvrdu agronoma",
  MIN_CLEAR_SHARE: "Spec 2026-11-20 (80 % of parcel pixels clear); privremeno, čeka potvrdu agronoma",
  ZONE_DELTA: "Spec 2026-11-20 (+-0.05 of the parcel's own median); privremeno, čeka potvrdu agronoma",
  MIN_ZONE_PIXELS: "Spec 2026-11-20 (about 0.5 ha of 20 m pixels); privremeno, čeka potvrdu agronoma",
  DROUGHT_NDMI_DROP: "Spec 2026-11-20; privremeno, čeka potvrdu agronoma",
  DROUGHT_BALANCE_MM: "Spec 2026-11-20 (30-day rain minus ET0); privremeno, čeka potvrdu agronoma",
  DROUGHT_FIRST_MONTH: "Spec 2026-11-20 (April to October only); privremeno, čeka potvrdu agronoma",
  DROUGHT_LAST_MONTH: "Spec 2026-11-20 (April to October only); privremeno, čeka potvrdu agronoma",
  NDVI: "Rouse et al. 1974, as cited by spec 2026-11-20, original not read",
  NDRE: "Barnes et al. 2000, Clevers and Gitelson 2013, as cited by spec 2026-11-20, originals not read",
  NDMI: "Gao 1996, Wilson and Sader 2002, as cited by spec 2026-11-20, originals not read",
};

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
