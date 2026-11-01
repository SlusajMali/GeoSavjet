// One calm sequential ramp (single blue hue, dark to light, lightness rises with the value) for score, yield and the legend.
// Lightness alone carries the order, so it stays readable for every kind of colour blindness. Cantaloupe is NOT in the ramp:
// it is kept for the selected site and the top three markers.
import type { ExpressionSpecification } from "maplibre-gl";

export type RGB = [number, number, number];

export const RAMP: RGB[] = [
  [14, 52, 80],
  [11, 90, 140],
  [2, 151, 222],
  [124, 203, 240],
  [234, 246, 252],
];

export const rampCss = (): string => RAMP.map((c, i) => `rgb(${c.join(",")}) ${Math.round((i / (RAMP.length - 1)) * 100)}%`).join(",");

export function rampAt(t: number): RGB {
  const x = Math.max(0, Math.min(1, t)) * (RAMP.length - 1);
  const i = Math.min(RAMP.length - 2, Math.floor(x));
  const f = x - i;
  const a = RAMP[i];
  const b = RAMP[i + 1];
  return [Math.round(a[0] + (b[0] - a[0]) * f), Math.round(a[1] + (b[1] - a[1]) * f), Math.round(a[2] + (b[2] - a[2]) * f)];
}

/** MapLibre `interpolate` expression stops for a value domain. */
export function rampExpression(prop: string, lo: number, hi: number): ExpressionSpecification {
  const out: unknown[] = ["interpolate", ["linear"], ["get", prop]];
  RAMP.forEach((c, i) => out.push(lo + ((hi - lo) * i) / (RAMP.length - 1), `rgb(${c.join(",")})`));
  return out as ExpressionSpecification;
}

export const SCORE_DOMAIN: [number, number] = [30, 90];
export const YIELD_DOMAIN: [number, number] = [1100, 1450];
