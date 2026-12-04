import area from "@turf/area";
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

/**
 * Parcels by overlap with a zone. `zone` is a MultiPolygon of disjoint convex pieces (zonePolygon's row runs), so a parcel's overlap is the sum of its
 * clips against the pieces beside it. Each hole is clipped the same way and its area subtracted. Features without Polygon/MultiPolygon coordinates are skipped.
 */
export function topParcels(zone: MultiPolygon, parcels: Feature<Area>[], n = 5): ParcelHit[] {
  const zoneM2 = area({ type: "Feature", properties: {}, geometry: zone });
  const pieces = zone.coordinates.map((c) => ({ ring: c[0], box: ringBox(c[0]) }));
  const hits: (ParcelHit & { m2: number })[] = [];
  for (const parcel of parcels) {
    const g = parcel.geometry;
    if (!g || (g.type !== "Polygon" && g.type !== "MultiPolygon") || !Array.isArray(g.coordinates) || !g.coordinates.length) continue;
    const polys = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
    let m2 = 0, best = null as { m2: number; ring: Ring } | null;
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
      m2 += overlap(outer, (cut, ia) => { if (!best || ia > best.m2) best = { m2: ia, ring: cut }; });
      for (const hole of holes) m2 -= overlap(hole);
    }
    if (!best || m2 < MIN_OVERLAP_M2) continue;
    const pt = pointOnFeature({ type: "Polygon", coordinates: [[...best.ring, best.ring[0]]] }).geometry.coordinates;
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
      m2,
    });
  }
  return hits
    .sort((a, b) => b.m2 - a.m2)
    .slice(0, n)
    .map(({ m2: _m2, ...h }) => h);
}
