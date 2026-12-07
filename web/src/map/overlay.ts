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
 * Model v2 (owner, 2026-12-07): dark blue, light blue, then vrlo pogodno (S1) split by the cell's index (score grid, 0..100)
 * into yellow, orange and amber for the very best. Steps in order, the last that matches wins. Nepogodno (4), no data (0)
 * and masked (255) have no colour. dataviz validator (dark mode): CVD worst adjacent ΔE 12.3, normal vision 16.1.
 * WARN accepted by the owner: #2A5DA8 is low contrast on the dark map; the legend and the click card name the class.
 */
export const CLASS_RAMP: readonly { cls: 1 | 2 | 3; min: number; rgb: readonly [number, number, number] }[] = [
  { cls: 3, min: 0, rgb: [42, 93, 168] }, // #2A5DA8 manje pogodno
  { cls: 2, min: 0, rgb: [63, 169, 218] }, // #3FA9DA pogodno uz ograničenja
  { cls: 1, min: 0, rgb: [242, 211, 91] }, // #F2D35B vrlo pogodno, index below 85
  { cls: 1, min: 85, rgb: [252, 138, 99] }, // #FC8A63 vrlo pogodno, 85 to 94
  { cls: 1, min: 95, rgb: [194, 94, 0] }, // #C25E00 najbolje, 95 and up
];
const CLASS_ALPHA = 205; // the v1 ramp's opacity
/** neighbouring municipalities (owner, 2026-12-07): same colours at about 28 % (b9d: 45 % read as strong as the chosen one on the dark satellite), so the chosen one stays first */
export const NEIGHBOUR_ALPHA = Math.round(CLASS_ALPHA * 0.28);

function classRgb(cls: number, score: number) {
  if (score === NODATA) return undefined; // a masked score never paints, whatever its class says
  let hit: (typeof CLASS_RAMP)[number]["rgb"] | undefined;
  for (const s of CLASS_RAMP) if (s.cls === cls && score >= s.min) hit = s.rgb;
  return hit;
}

/** Colour of one cell from its class and index; transparent for every class without a colour. */
export function classColor(cls: number, score: number, alpha = CLASS_ALPHA): Rgba {
  const c = classRgb(cls, score);
  return c ? [c[0], c[1], c[2], alpha] : [0, 0, 0, 0];
}

/** "#FC8A63" for a class and index with a colour (legend swatches, rating bars); null for the rest. */
export function classCss(cls: number, score: number): string | null {
  const c = classRgb(cls, score);
  return c ? "#" + c.map((x) => x.toString(16).padStart(2, "0")).join("").toUpperCase() : null;
}

/** Lookup tables per alpha, index (class << 8) | score, one RGBA word each: plain, and faded for the zones beside a selected one. */
const luts = new Map<number, [Uint32Array, Uint32Array]>();
function classLuts(alpha: number): [Uint32Array, Uint32Array] {
  let hit = luts.get(alpha);
  if (!hit) {
    hit = [new Uint32Array(65536), new Uint32Array(65536)];
    // written as bytes, so the words come out in the platform's own byte order
    const [plain, dim] = hit.map((t) => new Uint8Array(t.buffer));
    for (let cls = 1; cls <= 3; cls++) for (let s = 0; s < 256; s++) {
      const c = classColor(cls, s, alpha), i = ((cls << 8) | s) * 4;
      plain.set(c, i);
      dim.set([c[0], c[1], c[2], Math.round(c[3] * DIM_FACTOR)], i);
    }
    luts.set(alpha, hit);
  }
  return hit;
}

/** RGBA bytes for a class grid; the zone numbered `selected` gets the highlight, the other zones fade a little. */
export function classesToRgba(classes: Uint8Array, scores: Uint8Array, labels: Int32Array, selected: number, alpha = CLASS_ALPHA): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(new ArrayBuffer(classes.length * 4));
  const px = new Uint32Array(out.buffer);
  const [plain, dim] = classLuts(alpha);
  const hi = new Uint32Array(new Uint8Array(HIGHLIGHT_RGBA).buffer)[0];
  if (selected === 0) {
    for (let i = 0; i < classes.length; i++) px[i] = plain[(classes[i] << 8) | scores[i]];
  } else {
    for (let i = 0; i < classes.length; i++) {
      const l = labels[i], c = (classes[i] << 8) | scores[i];
      px[i] = l === 0 ? plain[c] : l === selected ? hi : dim[c];
    }
  }
  return out;
}

/** The centre cell of every k×k block, same west and north edge, k times the cell size (the faint neighbour layer and its click test). */
export function downsampleClasses(g: { x0: number; y1: number; cell_m: number; width: number; height: number }, classes: Uint8Array, scores: Uint8Array, k: number) {
  const width = Math.ceil(g.width / k), height = Math.ceil(g.height / k);
  const c = new Uint8Array(width * height), s = new Uint8Array(width * height);
  for (let r = 0; r < height; r++) for (let q = 0; q < width; q++) {
    const i = Math.min(r * k + (k >> 1), g.height - 1) * g.width + Math.min(q * k + (k >> 1), g.width - 1); // block centre: no half-block shift
    c[r * width + q] = classes[i];
    s[r * width + q] = scores[i];
  }
  return { x0: g.x0, y1: g.y1, cell_m: g.cell_m * k, width, height, classes: c, scores: s };
}
