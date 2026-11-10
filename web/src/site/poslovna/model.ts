// Pure helpers for the Poslovna lokacija tool: colour classes and the circle drawn around a clicked spot. No DOM here.
export { decodeFeatures } from "../../analysis/location";

/** Five sequential classes, lightness rises with the value (safe for colour-blind readers). Cantaloupe stays free for selection. */
export const RAMP = ["#17406B", "#0B6AB0", "#1E9CDB", "#72C8EF", "#E3F5FD"] as const;
/** Score classes: below 20, up to 0,85 of the Montenegrin median (43), around it (to 58 = 1,15), above it, far above (80+). */
export const SCORE_EDGES = [20, 43, 58, 80];
/** Class of a cell that a hard rule removes; drawn in a muted tone, never in the ramp. */
export const EXCLUDED_BIN = -1;

export function binOf(v: number, edges: number[]): number {
  let b = 0;
  while (b < edges.length && v >= edges[b]) b++;
  return b;
}

export function hexBin(cell: { excluded: string[] }, v: number, edges: number[]): number {
  return cell.excluded.length ? EXCLUDED_BIN : binOf(v, edges);
}

/** Class edges for counts per cell: quartile-like cuts of the positive values, rounded to tidy numbers. */
export function populationEdges(values: number[]): number[] {
  const v = values.filter((x) => x > 0).sort((a, b) => a - b);
  if (v.length < 5) return [10, 50, 200, 800];
  const q = (p: number) => v[Math.min(v.length - 1, Math.floor(p * v.length))];
  const tidy = (x: number) => {
    if (x < 10) return Math.max(1, Math.round(x));
    const mag = 10 ** Math.floor(Math.log10(x));
    return Math.round(x / mag) * mag;
  };
  const edges = [q(0.25), q(0.5), q(0.75), q(0.93)].map(tidy);
  for (let i = 1; i < edges.length; i++) if (edges[i] <= edges[i - 1]) edges[i] = edges[i - 1] + 1;
  return edges;
}

/** A closed ring of `n` points around a centre, radius in metres (flat-earth approximation, fine for under 5 km). */
export function circleRing(lon: number, lat: number, radius_m: number, n = 64): [number, number][] {
  const dLat = radius_m / 111320;
  const dLon = radius_m / (111320 * Math.cos((lat * Math.PI) / 180));
  const ring: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * 2 * Math.PI;
    ring.push([lon + dLon * Math.cos(a), lat + dLat * Math.sin(a)]);
  }
  return ring;
}
