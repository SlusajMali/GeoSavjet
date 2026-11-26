// Parcel outline maths: area and self-crossing test on (lon, lat) corners. Pure, no DOM.
export type Ring = [number, number][];

export const MIN_CORNERS = 3, MAX_CORNERS = 12;
/** Cap against typos and imported junk; the biggest real parcels are far below this. */
export const MAX_AREA_HA = 1000;

const M_PER_DEG = 111_320;
/** Local metres (x east, y north) around the first corner; fine for parcels, not for countries. */
function toMetres(p: Ring): Ring {
  const k = Math.cos((p[0][1] * Math.PI) / 180) * M_PER_DEG;
  return p.map(([lon, lat]) => [(lon - p[0][0]) * k, (lat - p[0][1]) * M_PER_DEG]);
}

export function polygonAreaHa(p: Ring): number {
  if (p.length < 3) return 0;
  const m = toMetres(p);
  let s = 0;
  for (let i = 0; i < m.length; i++) { const a = m[i], b = m[(i + 1) % m.length]; s += a[0] * b[1] - b[0] * a[1]; }
  return Math.abs(s) / 2 / 10_000;
}

const cross = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
const onSeg = (a: [number, number], b: [number, number], c: [number, number]) =>
  Math.min(a[0], b[0]) <= c[0] && c[0] <= Math.max(a[0], b[0]) && Math.min(a[1], b[1]) <= c[1] && c[1] <= Math.max(a[1], b[1]);
function segmentsTouch(a: [number, number], b: [number, number], c: [number, number], d: [number, number]): boolean {
  const d1 = cross(a, b, c), d2 = cross(a, b, d), d3 = cross(c, d, a), d4 = cross(c, d, b);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true;
  return (d1 === 0 && onSeg(a, b, c)) || (d2 === 0 && onSeg(a, b, d)) || (d3 === 0 && onSeg(c, d, a)) || (d4 === 0 && onSeg(c, d, b));
}

/** 3 to 12 corners, no repeated corner, no two edges touching except neighbours at their shared corner, non-zero area. */
export function isSimplePolygon(p: Ring): boolean {
  const n = p.length;
  if (n < MIN_CORNERS || n > MAX_CORNERS) return false;
  const m = toMetres(p);
  if (new Set(m.map((q) => q.join())).size !== n) return false;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (j === i + 1 || (i === 0 && j === n - 1)) continue; // neighbours share a corner
      if (segmentsTouch(m[i], m[(i + 1) % n], m[j], m[(j + 1) % n])) return false;
    }
  }
  // a spike (neighbour edge folded back on itself) has collinear corners and zero overlap area
  for (let i = 0; i < n; i++) {
    const a = m[i], b = m[(i + 1) % n], c = m[(i + 2) % n];
    if (cross(a, b, c) === 0 && (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) < 0) return false;
  }
  return polygonAreaHa(p) > 0;
}
