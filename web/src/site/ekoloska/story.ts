// Shared numbers of the Ekološka story: slide count, curves for tree health and tree position, small maths helpers.
export const N = 10;
/** the story is drawn in a logical space that is always 900 high; the width follows the window (1440 on desktop) */
export const HH = 900;

export const cl = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const sm = (x: number) => { x = cl(x); return x * x * (3 - 2 * x); };
export const rng = (a: number) => () => {
  a |= 0; a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** what the canvases need to know about the stage */
export interface View {
  /** logical width, 1440 on desktop */
  W: number;
  /** canvas pixels per logical unit (device pixel ratio times stage scale) */
  k: number;
}

export const HEALTH = [0, 0.1, 0.2, 0.3, 0.38, 0.5, 0.62, 0.75, 0.88, 1]; // tree health at each slide
export const TX = [0.8, 0.2, 0.8, 0.5, 0.5, 0.5, 0.5, 0.8, 0.2, 0.82]; // tree x (share of width) at each slide, opposite the text panel

export function health(p: number) {
  const k = Math.min(N - 2, Math.floor(p));
  return lerp(HEALTH[k], HEALTH[k + 1], sm((p - k - 0.4) / 0.6));
}
export function treeX(p: number, W: number, rm: boolean) {
  if (rm) return W * TX[Math.round(p)];
  const k = Math.min(N - 2, Math.floor(p));
  return W * lerp(TX[k], TX[k + 1], sm((p - k - 0.25) / 0.75));
}
