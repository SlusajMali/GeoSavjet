import { NODATA } from "../analysis/grid";

export type Rgba = [number, number, number, number];

/** Suitability ramp (score 60 to 100): deep blue, blue, light blue, orange, peach. Lightness rises at every step, so it reads without colour. */
export const RAMP: [score: number, rgb: [number, number, number]][] = [
  [60, [42, 93, 168]], // #2A5DA8
  [70, [15, 134, 200]], // #0F86C8
  [80, [63, 169, 218]], // #3FA9DA
  [90, [252, 138, 99]], // #FC8A63
  [100, [254, 208, 181]], // #FED0B5
];
/** Second tier, scores 40 to 59: "manje pogodno". A pale sand outside the blue-to-peach ramp, so it never reads as a lower step of it. */
export const WEAK_MIN = 40;
export const WEAK_RGBA: Rgba = [232, 217, 160, 150]; // #E8D9A0
const HIGHLIGHT_RGBA: Rgba = [255, 255, 255, 90]; // light tint, so the map under the selected zone stays readable
const DIM_FACTOR = 0.5; // other zones fade a little while one is selected

/** Colour of one score cell. Under 40 and no-data stay transparent. */
export function rampColor(score: number): Rgba {
  if (score === NODATA || score < WEAK_MIN) return [0, 0, 0, 0];
  if (score < 60) return WEAK_RGBA;
  for (let i = 1; i < RAMP.length; i++) {
    const [s1, c1] = RAMP[i];
    if (score <= s1) {
      const [s0, c0] = RAMP[i - 1];
      const t = (score - s0) / (s1 - s0);
      return [0, 1, 2].map((k) => Math.round(c0[k] + (c1[k] - c0[k]) * t)).concat(205) as Rgba;
    }
  }
  return [...RAMP[RAMP.length - 1][1], 205] as Rgba;
}

/** CSS colour of the ramp at a share 0..1 of the 60..100 range (used by the legend and the factor bars). */
export function rampCss(t: number): string {
  const [r, g, b] = rampColor(60 + Math.min(Math.max(t, 0), 1) * 40);
  return `rgb(${r} ${g} ${b})`;
}

/** RGBA bytes for a whole grid; cells of the zone numbered `selected` get the highlight colour, the rest fade a little. */
export function scoresToRgba(scores: Uint8Array, labels: Int32Array, selected: number): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(new ArrayBuffer(scores.length * 4));
  for (let i = 0; i < scores.length; i++) {
    let c: Rgba;
    if (selected !== 0 && labels[i] === selected) c = HIGHLIGHT_RGBA;
    else {
      c = rampColor(scores[i]);
      if (selected !== 0 && labels[i] !== 0) c = [c[0], c[1], c[2], Math.round(c[3] * DIM_FACTOR)];
    }
    out[i * 4] = c[0];
    out[i * 4 + 1] = c[1];
    out[i * 4 + 2] = c[2];
    out[i * 4 + 3] = c[3];
  }
  return out;
}

/**
 * Model v2: one colour per FAO class of <crop>/<slug>.class.bin.gz, taken from the live v1 ramp above (owner, 2026-12-07:
 * orange is suitable, blue is worse). Lightness falls with the class, so it reads without colour. Nepogodno (4), no data (0)
 * and masked (255) have no colour. dataviz validator: CVD worst adjacent ΔE 16.8 (protan), normal vision 21.9.
 */
export const CLASS_RAMP: Record<1 | 2 | 3, readonly [number, number, number]> = {
  1: [252, 138, 99], // #FC8A63 vrlo pogodno
  2: [63, 169, 218], // #3FA9DA pogodno uz ograničenja
  3: [42, 93, 168], // #2A5DA8 manje pogodno
};
const CLASS_ALPHA = 205; // the v1 ramp's opacity

/** Colour of one class code; transparent for every code without a colour. */
export function classColor(cls: number): Rgba {
  const c = CLASS_RAMP[cls as 1 | 2 | 3];
  return c ? [c[0], c[1], c[2], CLASS_ALPHA] : [0, 0, 0, 0];
}

/** "#FC8A63" for a class with a colour (legend swatches, rating bars); null for the rest. */
export function classCss(cls: number): string | null {
  const c = CLASS_RAMP[cls as 1 | 2 | 3];
  return c ? "#" + c.map((x) => x.toString(16).padStart(2, "0")).join("").toUpperCase() : null;
}

/** RGBA bytes for a class grid; the zone numbered `selected` gets the highlight, the other zones fade a little. */
export function classesToRgba(classes: Uint8Array, labels: Int32Array, selected: number): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(new ArrayBuffer(classes.length * 4));
  for (let i = 0; i < classes.length; i++) {
    let c: Rgba;
    if (selected !== 0 && labels[i] === selected) c = HIGHLIGHT_RGBA;
    else {
      c = classColor(classes[i]);
      if (selected !== 0 && labels[i] !== 0) c = [c[0], c[1], c[2], Math.round(c[3] * DIM_FACTOR)];
    }
    out.set(c, i * 4);
  }
  return out;
}
