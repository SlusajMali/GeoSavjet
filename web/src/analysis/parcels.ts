import area from "@turf/area";
import intersect from "@turf/intersect";
import pointOnFeature from "@turf/point-on-feature";
import type { Feature, MultiPolygon, Polygon } from "geojson";

type Area = Polygon | MultiPolygon;

export interface ParcelHit {
  broj: string;
  overlapHa: number;
  shareOfZone: number;
  shareOfParcel: number;
  point: { lat: number; lng: number };
  link: string;
  /** true when this hit overlaps another shown hit by more than half of the smaller one (source parcels overlap in the cadastre) */
  overlaps: boolean;
}

/** emapa.me share link; 19269 is the fixed magic number, zoom defaults to 18. */
export function emapaParcelLink(p: { lat: number; lng: number; broj?: string | number; zoom?: number }): string {
  const raw = ["19269", Math.round(p.lat * 1e6), Math.round(p.lng * 1e6), p.zoom ?? 18, ...(p.broj === undefined || p.broj === "" ? [] : [p.broj])].join("|"); // id is optional: without it the link only centres the map (recon 2026-12-04)
  const s = btoa(String.fromCharCode(...new TextEncoder().encode(raw)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  return `https://emapa.me/?s=${s}`;
}

const MIN_OVERLAP_M2 = 100;

type Ring = number[][];

/** Sutherland-Hodgman: `subject` (closed ring, any shape) cut by a convex `clip` ring. Returns an open ring, empty when nothing is left. A turf/polyclip intersect costs about 2 ms a call, which is far too slow for thousands of parcels. */
function clipConvex(subject: Ring, clip: Ring): Ring {
  const turn = clip.slice(0, -1).reduce((sum, p, i) => sum + p[0] * clip[i + 1][1] - clip[i + 1][0] * p[1], 0) >= 0 ? 1 : -1;
  let out = subject.slice(0, -1);
  for (let i = 0; i < clip.length - 1 && out.length; i++) {
    const [a, b] = [clip[i], clip[i + 1]];
    const side = (p: number[]) => turn * ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]));
    const inp = out;
    out = [];
    inp.forEach((cur, j) => {
      const prev = inp[(j + inp.length - 1) % inp.length];
      const [sc, sp] = [side(cur), side(prev)];
      if ((sc >= 0) !== (sp >= 0)) { const t = sp / (sp - sc); out.push([prev[0] + t * (cur[0] - prev[0]), prev[1] + t * (cur[1] - prev[1])]); }
      if (sc >= 0) out.push(cur);
    });
  }
  return out.length < 3 ? [] : out;
}

const ringBox = (r: Ring) => r.reduce((b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])], [Infinity, Infinity, -Infinity, -Infinity]);

/** Pin inside the clipped (open) outer ring and outside its holes: midpoint of the widest even-odd span on a horizontal line through the vertex mean. */
function pinPoint(ring: Ring, holes: Ring[]): number[] {
  const y = ring.reduce((t, p) => t + p[1], 0) / ring.length;
  const xs: number[] = [];
  for (const r of [ring, ...holes]) for (let i = 0; i < r.length; i++) {
    const [a, b] = [r[i], r[(i + 1) % r.length]]; // % also closes the open clip ring; the closing duplicate of a hole gives a zero-length edge that never crosses
    if ((a[1] <= y) !== (b[1] <= y)) xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
  }
  xs.sort((p, q) => p - q);
  let best = -1, x = 0;
  for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] > best) { best = xs[i + 1] - xs[i]; x = (xs[i] + xs[i + 1]) / 2; }
  return best >= 0 ? [x, y] : pointOnFeature({ type: "Polygon", coordinates: [[...ring, ring[0]]] }).geometry.coordinates;
}

/**
 * Parcels by overlap with a zone. `zone` is a MultiPolygon of disjoint convex pieces (zonePolygon's row runs), so a parcel's overlap is the sum of its
 * clips against the pieces beside it. Each hole is clipped the same way and its area subtracted. Features without Polygon/MultiPolygon coordinates are skipped.
 */
export function topParcels(zone: MultiPolygon, parcels: Feature<Area>[], n = 5): ParcelHit[] {
  const zoneM2 = area({ type: "Feature", properties: {}, geometry: zone });
  const pieces = zone.coordinates.map((c) => ({ ring: c[0], box: ringBox(c[0]) }));
  const hits: (ParcelHit & { m2: number; cuts: Ring[] })[] = [];
  for (const parcel of parcels) {
    const g = parcel.geometry;
    if (!g || (g.type !== "Polygon" && g.type !== "MultiPolygon") || !Array.isArray(g.coordinates) || !g.coordinates.length) continue;
    const polys = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
    let m2 = 0, best = null as { m2: number; ring: Ring; holes: Ring[] } | null;
    const cuts: Ring[] = [];
    const overlap = (ring: Ring, onCut?: (cut: Ring, ia: number) => void) => {
      const box = ringBox(ring);
      let sum = 0;
      for (const p of pieces) {
        if (p.box[2] < box[0] || p.box[0] > box[2] || p.box[3] < box[1] || p.box[1] > box[3]) continue;
        const cut = clipConvex(ring, p.ring);
        if (!cut.length) continue;
        const ia = area({ type: "Polygon", coordinates: [[...cut, cut[0]]] });
        sum += ia;
        onCut?.(cut, ia);
      }
      return sum;
    };
    for (const [outer, ...holes] of polys) {
      m2 += overlap(outer, (cut, ia) => { cuts.push(cut); if (!best || ia > best.m2) best = { m2: ia, ring: cut, holes }; });
      for (const hole of holes) m2 -= overlap(hole);
    }
    if (!best || m2 < MIN_OVERLAP_M2) continue;
    const pt = pinPoint(best.ring, best.holes);
    const props = parcel.properties ?? {};
    const broj = String(props.Broj_parcele ?? "");
    const point = { lat: pt[1], lng: pt[0] };
    hits.push({
      broj,
      overlapHa: m2 / 1e4,
      shareOfZone: m2 / zoneM2,
      shareOfParcel: m2 / area(parcel),
      point,
      link: emapaParcelLink({ ...point, broj }),
      overlaps: false,
      m2,
      cuts,
    });
  }
  const top = hits.sort((a, b) => b.m2 - a.m2).slice(0, n);
  // shortcut: ignores holes when comparing hits, fine for a note; n is small so the slow turf intersect runs on few pairs
  const poly = (c: Ring) => ({ type: "Feature" as const, properties: {}, geometry: { type: "Polygon" as const, coordinates: [[...c, c[0]]] } });
  const shared = (a: Ring[], b: Ring[]) => a.reduce((t, x) => t + b.reduce((u, y) => {
    try { const i = intersect({ type: "FeatureCollection", features: [poly(x), poly(y)] }); return u + (i ? area(i) : 0); } catch { return u; }
  }, 0), 0);
  top.forEach((a, i) => top.slice(i + 1).forEach((b) => {
    if (shared(a.cuts, b.cuts) > Math.min(a.m2, b.m2) / 2) a.overlaps = b.overlaps = true;
  }));
  return top.map(({ m2: _m2, cuts: _c, ...h }) => h);
}
