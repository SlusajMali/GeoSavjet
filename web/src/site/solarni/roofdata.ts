// Roof calculator data: OSM building footprints per municipality (data-prep 32_build_roofs.py), the settlement mask and the place list.
// The roofs file holds centroids only (area, height, kind, kWh per m2). The map draws the real OSM polygons from OpenFreeMap's building layer
// and joins each one to the roofs row whose centroid it contains (joinFootprints); rectangles of the same area are only the fallback
// when the tile server does not answer.
import type { Feature, FeatureCollection, MultiPolygon, Polygon, Position } from "geojson";
import { fetchData } from "../../data/fetchData";
import { gunzip } from "../../data/decode";

export type RoofKind = "house" | "apartments" | "other";

export interface RoofBuilding {
  /** "r<row>" for a roofs row, "o<id>" for an OpenFreeMap polygon */
  id: string;
  lon: number;
  lat: number;
  /** footprint, not roof */
  m2: number;
  /** metres, from the height tag, else levels times 3, else 6 */
  h: number;
  /** longest footprint edge, compass degrees 0..179 */
  az: number;
  kind: RoofKind;
  /** kwh_m2_year from the file: already includes the 40 % usable share and panels south at 30 degrees; never scale it again */
  kwhM2: number | null;
  /** yearly kWh of the whole roof = footprint m2 times kwhM2; null where the yield grid has no value */
  kwh: number | null;
}

export interface RoofFile {
  slug: string;
  name: string;
  usableShare: number;
  buildings: RoofBuilding[];
}

export interface Settlement {
  name: string;
  /** null for a few places on a border */
  municipality: string | null;
  lon: number;
  lat: number;
  buildings: number;
}

interface RawRoofFile {
  slug: string;
  name: string;
  fields: string[];
  kinds: RoofKind[];
  usable_roof_share: number;
  rows: Array<Array<number | null>>;
}

export const LEVEL_M = 3;
export const DEFAULT_H = 6;
/**
 * Five classes of whole-roof kWh, one hue (blue) from dark to light, checked with the dataviz validator on the map ground #05090D:
 * monotone lightness, visible steps, darkest class 2.8:1 against the ground, hue spread 9 degrees. Melon stays for the chosen building.
 */
export const ROOF_CLASSES = ["#2A5A8C", "#3474AE", "#4E93CF", "#7FB5E4", "#BFDDF5"] as const;

/** Quantile class limits (k - 1 of them) of the values, rounded to hundreds and strictly rising; [] when there are too few values. */
export function quantileBreaks(values: number[], k = ROOF_CLASSES.length): number[] {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (v.length < k) return [];
  const out: number[] = [];
  for (let i = 1; i < k; i++) {
    const q = Math.round(v[Math.min(v.length - 1, Math.floor((i * v.length) / k))] / 100) * 100;
    if (!out.length || q > out[out.length - 1]) out.push(q);
  }
  return out;
}

/** Height rule from the brief: tagged height, else levels times 3 m, else 6 m. */
export function buildingHeight(height: number | null, levels: number | null): number {
  if (height !== null && height > 0) return height;
  if (levels !== null && levels > 0) return levels * LEVEL_M;
  return DEFAULT_H;
}

export function parseRoofFile(raw: RawRoofFile): RoofFile {
  const at = (k: string) => raw.fields.indexOf(k);
  const [iLon, iLat, iA, iH, iL, iAz, iK, iY] = ["lon", "lat", "area_m2", "height_m", "levels", "azimuth_deg", "kind", "kwh_m2_year"].map(at);
  const buildings = raw.rows.map((r, id): RoofBuilding => {
    const m2 = r[iA] ?? 0;
    const y = r[iY];
    return {
      id: `r${id}`,
      lon: r[iLon] as number,
      lat: r[iLat] as number,
      m2,
      h: buildingHeight(r[iH], r[iL]),
      az: r[iAz] ?? 0,
      kind: raw.kinds[r[iK] ?? 2] ?? "other",
      kwhM2: y,
      kwh: y === null ? null : Math.round(m2 * y),
    };
  });
  return { slug: raw.slug, name: raw.name, usableShare: raw.usable_roof_share, buildings };
}

const M_PER_DEG = 111_320;

/** Rectangle of `m2` square metres, long side along compass bearing `az`, ratio 1.6 to 1 (footprint shape is not in the file). */
export function footprintRing(b: Pick<RoofBuilding, "lon" | "lat" | "m2" | "az">, ratio = 1.6): Position[] {
  const long = Math.sqrt(b.m2 * ratio) / 2;
  const short = Math.sqrt(b.m2 / ratio) / 2;
  const t = (b.az * Math.PI) / 180;
  const ux = Math.sin(t), uy = Math.cos(t); // along the long edge (east, north)
  const vx = Math.cos(t), vy = -Math.sin(t); // across it
  const kx = 1 / (M_PER_DEG * Math.cos((b.lat * Math.PI) / 180)), ky = 1 / M_PER_DEG;
  const pt = (a: number, c: number): Position => [
    Math.round((b.lon + (ux * a + vx * c) * kx) * 1e6) / 1e6,
    Math.round((b.lat + (uy * a + vy * c) * ky) * 1e6) / 1e6,
  ];
  return [pt(-long, -short), pt(long, -short), pt(long, short), pt(-long, short), pt(-long, -short)];
}

/** Fallback drawing: each row as a rectangle of its area. */
export function buildingsGeoJSON(f: RoofFile): FeatureCollection<Polygon> {
  return {
    type: "FeatureCollection",
    features: f.buildings.map((b) => ({
      type: "Feature",
      properties: { key: b.id, h: b.h, kwh: b.kwh ?? -1, kind: b.kind },
      geometry: { type: "Polygon", coordinates: [footprintRing(b)] },
    })),
  };
}

/** The roof slope facing closest to south, as a PVGIS aspect (0 south, -90 east, 90 west), snapped to 45 degrees. */
export function roofAspect(az: number): number {
  const face = [az + 90, az - 90].map((d) => ((d % 360) + 360) % 360);
  const best = face.reduce((a, d) => (Math.abs(d - 180) < Math.abs(a - 180) ? d : a));
  const aspect = Math.round((best - 180) / 45) * 45;
  return aspect === -180 ? 180 : aspect;
}

/** Everything outside the settlements as dim polygons: the world with each settlement as a hole, plus the forest and water holes inside them. */
export function dimOutside(mask: FeatureCollection<Polygon | MultiPolygon>, bbox: [number, number, number, number]): FeatureCollection<Polygon> {
  const [w, s, e, n] = bbox;
  const world: Position[][] = [[[w, s], [e, s], [e, n], [w, n], [w, s]]];
  const islands: Feature<Polygon>[] = [];
  for (const f of mask.features) {
    const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
    for (const rings of polys) {
      world.push(rings[0]);
      for (const inner of rings.slice(1)) islands.push({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [inner] } });
    }
  }
  return { type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: world } }, ...islands] };
}

/** Lower case without diacritics, so "zagoric" finds "Zagorič". */
export const fold = (s: string): string => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "dj");

/** Settlements whose name contains the query, largest first; names starting with it come before the rest. */
export function findSettlements(list: Settlement[], q: string, muni?: string, n = 8): Settlement[] {
  const f = fold(q.trim());
  const pool = list.filter((s) => (!muni || s.municipality === muni) && (!f || fold(s.name).includes(f)));
  return pool.sort((a, b) => Number(fold(b.name).startsWith(f)) - Number(fold(a.name).startsWith(f)) || b.buildings - a.buildings).slice(0, n);
}

async function gzJson<T>(url: string): Promise<T> {
  const r = await fetchData(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return JSON.parse(new TextDecoder().decode(await gunzip(await r.arrayBuffer()))) as T;
}

const roofCache = new Map<string, Promise<RoofFile>>();
export function loadRoofs(slug: string): Promise<RoofFile> {
  let p = roofCache.get(slug);
  if (!p) {
    p = gzJson<RawRoofFile>(`/data/solar/roofs/${slug}.json.gz`).then(parseRoofFile);
    p.catch(() => roofCache.delete(slug));
    roofCache.set(slug, p);
  }
  return p;
}

/** Outlines of the Overture/Microsoft rows (property i = row index in the roofs file); OpenFreeMap does not draw these. */
export const loadMlOutlines = (slug: string) => gzJson<FeatureCollection<Polygon | MultiPolygon, { i: number }>>(`/data/solar/roofs-ml/${slug}.json.gz`);

export const loadMask = () => gzJson<FeatureCollection<Polygon | MultiPolygon>>("/data/solar/roofs/settlement_mask.json.gz");

export async function loadSettlements(): Promise<Settlement[]> {
  const r = await fetchData("/data/solar/roofs/settlements.json");
  if (!r.ok) throw new Error(`settlements: ${r.status}`);
  return (await r.json()) as Settlement[];
}

// ---- join of OpenFreeMap polygons to the roofs rows ----

export interface OfmPiece {
  /** tile feature id; pieces of one building cut at tile edges share it */
  id: string | number | undefined;
  rings: Position[][];
  /** OpenMapTiles render_height, metres */
  height?: number;
}

const ringArea = (r: Position[], lat: number): number => {
  const kx = M_PER_DEG * Math.cos((lat * Math.PI) / 180);
  let a = 0;
  for (let i = 0; i < r.length - 1; i++) a += r[i][0] * kx * r[i + 1][1] * M_PER_DEG - r[i + 1][0] * kx * r[i][1] * M_PER_DEG;
  return Math.abs(a / 2);
};
const inRing = (x: number, y: number, r: Position[]): boolean => {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    if (r[i][1] > y !== r[j][1] > y && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) inside = !inside;
  }
  return inside;
};
/** Compass bearing 0..179 of the longest edge. */
function longestEdge(r: Position[], lat: number): number {
  const kx = Math.cos((lat * Math.PI) / 180);
  let best = 0, az = 0;
  for (let i = 0; i < r.length - 1; i++) {
    const dx = (r[i + 1][0] - r[i][0]) * kx, dy = r[i + 1][1] - r[i][1], l = dx * dx + dy * dy;
    if (l > best) { best = l; az = ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 180; }
  }
  return Math.round(az);
}

const CELL = 500; // grid of 1/500 degree for the row lookup
const cellKey = (lon: number, lat: number) => `${Math.floor(lon * CELL)},${Math.floor(lat * CELL)}`;

/**
 * Real footprints with our numbers. Pieces are grouped by tile id (a building cut at a tile edge is one building), the area is the
 * polygon's own, and kind and kWh per m2 come from the roofs row whose centroid lies inside, else the nearest row within 25 m.
 * Height follows the brief through the row (tag, else levels times 3 m, else 6 m); a polygon without a row uses render_height, else 6 m.
 */
export function joinFootprints(pieces: OfmPiece[], rows: RoofBuilding[]): { fc: FeatureCollection<Polygon>; buildings: Map<string, RoofBuilding> } {
  const grid = new Map<string, RoofBuilding[]>();
  for (const r of rows) {
    const k = cellKey(r.lon, r.lat);
    (grid.get(k) ?? grid.set(k, []).get(k)!).push(r);
  }
  const near = (lon: number, lat: number): RoofBuilding[] => {
    const out: RoofBuilding[] = [];
    const cx = Math.floor(lon * CELL), cy = Math.floor(lat * CELL);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) out.push(...(grid.get(`${cx + dx},${cy + dy}`) ?? []));
    return out;
  };
  // Group pieces: same tile id AND touching boxes (ids are not unique across the whole view, a building cut at a tile edge is).
  // Exact duplicates that querySourceFeatures returns from overlapping tiles are skipped.
  type Group = { ps: OfmPiece[]; box: [number, number, number, number] };
  const byId = new Map<string, Group[]>();
  const groups = new Map<string, OfmPiece[]>();
  const seen = new Set<string>();
  const EPS = 0.00002; // about 2 m
  for (const p of pieces) {
    const r0 = p.rings[0];
    if (!r0 || r0.length < 4) continue;
    const sig = r0.slice(0, 3).map((c) => c.join(",")).join(";") + r0.length;
    if (seen.has(sig)) continue;
    seen.add(sig);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of r0) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    const id = p.id === undefined ? `c${sig}` : String(p.id);
    const list = byId.get(id) ?? byId.set(id, []).get(id)!;
    const g = list.find((q) => x0 <= q.box[2] + EPS && x1 >= q.box[0] - EPS && y0 <= q.box[3] + EPS && y1 >= q.box[1] - EPS);
    if (g) { g.ps.push(p); g.box = [Math.min(g.box[0], x0), Math.min(g.box[1], y0), Math.max(g.box[2], x1), Math.max(g.box[3], y1)]; }
    else { const ng: Group = { ps: [p], box: [x0, y0, x1, y1] }; list.push(ng); groups.set(list.length > 1 ? `${id}_${list.length}` : id, ng.ps); }
  }
  const features: Feature<Polygon>[] = [];
  const buildings = new Map<string, RoofBuilding>();
  for (const [k, ps] of groups) {
    let area = 0, sx = 0, sy = 0, big: Position[] = ps[0].rings[0], bigA = -1;
    for (const p of ps) {
      const r0 = p.rings[0];
      let cx = 0, cy = 0;
      for (let i = 0; i < r0.length - 1; i++) { cx += r0[i][0]; cy += r0[i][1]; }
      cx /= r0.length - 1; cy /= r0.length - 1;
      const a = Math.max(0, ringArea(r0, cy) - p.rings.slice(1).reduce((s, h) => s + ringArea(h, cy), 0));
      area += a; sx += cx * a; sy += cy * a;
      if (a > bigA) { bigA = a; big = r0; }
    }
    if (area < 1) continue;
    const lon = sx / area, lat = sy / area;
    const cand = near(lon, lat);
    let row = cand.find((r) => ps.some((p) => inRing(r.lon, r.lat, p.rings[0])));
    if (!row) {
      let best = 25;
      for (const r of cand) {
        const d = Math.hypot((r.lon - lon) * M_PER_DEG * Math.cos((lat * Math.PI) / 180), (r.lat - lat) * M_PER_DEG);
        if (d < best) { best = d; row = r; }
      }
    }
    const h = row ? row.h : ps[0].height && ps[0].height > 0 ? ps[0].height : DEFAULT_H;
    const m2 = Math.round(area);
    const b: RoofBuilding = {
      id: `o${k}`,
      lon, lat, m2, h,
      az: longestEdge(big, lat),
      kind: row?.kind ?? "other",
      kwhM2: row?.kwhM2 ?? null,
      kwh: row?.kwhM2 == null ? null : Math.round(m2 * row.kwhM2),
    };
    buildings.set(b.id, b);
    for (const p of ps) features.push({ type: "Feature", properties: { key: b.id, h, kwh: b.kwh ?? -1, kind: b.kind }, geometry: { type: "Polygon", coordinates: p.rings } });
  }
  return { fc: { type: "FeatureCollection", features }, buildings };
}
