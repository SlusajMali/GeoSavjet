import { NODATA } from "../analysis/grid";

export type Rgba = [number, number, number, number];

const STOPS: [score: number, rgb: [number, number, number]][] = [
  [60, [31, 111, 139]], // blue-teal
  [80, [47, 181, 141]], // green
  [100, [200, 240, 143]], // light yellow-green: lightest = best, so the ramp reads without colour too
];
const WEAK_RGBA: Rgba = [27, 78, 140, 70]; // middling scores: a faint blue wash
const HIGHLIGHT_RGBA: Rgba = [236, 255, 214, 255];

/** Colour of one score cell. Under 30 and no-data stay transparent. */
export function rampColor(score: number): Rgba {
  if (score === NODATA || score < 30) return [0, 0, 0, 0];
  if (score < 60) return WEAK_RGBA;
  for (let i = 1; i < STOPS.length; i++) {
    const [s1, c1] = STOPS[i];
    if (score <= s1) {
      const [s0, c0] = STOPS[i - 1];
      const t = (score - s0) / (s1 - s0);
      return [0, 1, 2].map((k) => Math.round(c0[k] + (c1[k] - c0[k]) * t)).concat(215) as Rgba;
    }
  }
  return [...STOPS[STOPS.length - 1][1], 215] as Rgba;
}

/** RGBA bytes for a whole grid; cells of the zone numbered `selected` get the highlight colour. */
export function scoresToRgba(scores: Uint8Array, labels: Int32Array, selected: number): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(new ArrayBuffer(scores.length * 4));
  for (let i = 0; i < scores.length; i++) {
    const c = selected !== 0 && labels[i] === selected ? HIGHLIGHT_RGBA : rampColor(scores[i]);
    out[i * 4] = c[0];
    out[i * 4 + 1] = c[1];
    out[i * 4 + 2] = c[2];
    out[i * 4 + 3] = c[3];
  }
  return out;
}
