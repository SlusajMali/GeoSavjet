import { pointInPolygon } from "./cropstatus";
export type Bounds = [west: number, south: number, east: number, north: number];

interface PolygonGeometry {
  type: "Polygon" | "MultiPolygon";
  coordinates: number[][][] | number[][][][];
}

export function geometryBounds(geometry: PolygonGeometry): Bounds {
  const polygons = (geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates) as number[][][][];
  const b: Bounds = [Infinity, Infinity, -Infinity, -Infinity];
  for (const polygon of polygons)
    for (const ring of polygon)
      for (const [lon, lat] of ring) {
        if (lon < b[0]) b[0] = lon;
        if (lat < b[1]) b[1] = lat;
        if (lon > b[2]) b[2] = lon;
        if (lat > b[3]) b[3] = lat;
      }
  return b;
}

const TOUCH_DEG = 0.003; // about 300 m: the outlines are simplified, so shared borders meet within this, not exactly

const vertices = (g: PolygonGeometry) => ((g.type === "Polygon" ? [g.coordinates] : g.coordinates) as number[][][][]).flat(2);

/** Slugs of the municipalities whose outline touches the chosen one (a vertex of each within TOUCH_DEG). */
export function neighbourSlugs(b: { features: { properties: { slug: string }; geometry: PolygonGeometry }[] }, slug: string): string[] {
  const me = b.features.find((f) => f.properties.slug === slug);
  if (!me) return [];
  const [w, s, e, n] = geometryBounds(me.geometry);
  const mine = vertices(me.geometry);
  return b.features.filter((f) => {
    if (f === me) return false;
    const [w2, s2, e2, n2] = geometryBounds(f.geometry);
    if (w2 > e + TOUCH_DEG || e2 < w - TOUCH_DEG || s2 > n + TOUCH_DEG || n2 < s - TOUCH_DEG) return false;
    return vertices(f.geometry).some(([x, y]) => mine.some(([a, c]) => Math.abs(a - x) < TOUCH_DEG && Math.abs(c - y) < TOUCH_DEG));
  }).map((f) => f.properties.slug);
}

/** Point inside a municipality outline: even-odd over every ring, so holes and the parts of a multipolygon both work. */
export function inGeometry(geometry: PolygonGeometry, lon: number, lat: number): boolean {
  const rings = (geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates).flat() as [number, number][][];
  return rings.filter((r) => pointInPolygon(lon, lat, r)).length % 2 === 1;
}
