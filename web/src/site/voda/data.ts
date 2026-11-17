// Loaders and shapes of the Voda page data (all static files under public/data/water).
import type { BodySeries, BodyType, MonthRecordX } from "../../analysis/waterstatus";
import { loadBoundaries, type Boundaries } from "../../data/extras";
import { dataUrl, fetchData } from "../../data/fetchData";

/** A monitored water body: a lake, a stretch of a river or the sea strip of a coastal municipality. */
export interface Body {
  id: string;
  type: BodyType;
  label: string;
  kind: string;
  region: string;
  area_km2: number;
  scale_m: number;
  centre: [number, number];
  /** municipality slugs, the biggest share first */
  m: string[];
  /** shore polygon (lakes) or the strip (sea); rivers are drawn from the OSM river layer by `river` */
  geometry?: GeoJSON.Polygon;
  river?: string;
  bb?: [number, number, number, number];
  length_km?: number;
  coast_km?: number;
  series: BodySeries;
  /** true when the satellite series of this body is not built yet: it stays listed, with an honest empty state */
  pending?: boolean;
}
interface LakeMeta {
  id: string; label: string; kind: string; region: string; area_km2: number; scale_m: number; centre: [number, number]; geometry: GeoJSON.Polygon;
}
interface MonitorMeta extends Omit<Body, "series" | "m"> { m: string[]; monthsWithIndices?: number; monthsTotal?: number }

export interface MuniStat {
  rivers_km: number;
  streams_km: number;
  bodies: number;
  reservoirs: number;
  wetlands_km2: number;
  lakes: string[];
}
/** A named waterway of OpenStreetMap. t = "r" river or canal, "s" stream. */
export interface RiverEntry {
  n: string;
  t: "r" | "s";
  km: number;
  bb: [number, number, number, number];
  m: string[];
}
export interface WaterIndex {
  municipalities: Record<string, MuniStat>;
  lakeMunicipalities: Record<string, string[]>;
  rivers: RiverEntry[];
}
export interface Summary {
  from: string;
  to: string;
  source: string;
  generated?: string;
  lakes?: { id: string; lastClearDay?: string }[];
}
export interface OccurrenceMeta {
  bounds: [number, number, number, number];
}
export interface WaterData {
  boundaries: Boundaries;
  bodies: Body[];
  index: WaterIndex;
  summary: Summary;
  occ: OccurrenceMeta;
  /** true when the worst-case demo bodies are mixed in (?worst=1) */
  worst: boolean;
}

const base = () => new URL(`${import.meta.env.BASE_URL}data/water/`, location.href).href;
/** Plain URL (no version), for fetchData; map sources use waterSrc. */
export const waterUrl = (file: string) => base() + file;
export const waterSrc = (file: string) => dataUrl(waterUrl(file));

async function get<T>(file: string): Promise<T> {
  const res = await fetchData(waterUrl(file));
  if (!res.ok) throw new Error(`Ne mogu učitati ${file} (${res.status})`);
  return (await res.json()) as T;
}
const maybe = async <T>(file: string): Promise<T | null> => {
  try {
    return await get<T>(file);
  } catch {
    return null;
  }
};

export async function loadWater(): Promise<WaterData> {
  const [boundaries, lakesFile, monitor, index, summary, occ] = await Promise.all([
    loadBoundaries(),
    get<{ lakes: LakeMeta[] }>("lakes.json"),
    maybe<{ bodies: MonitorMeta[] }>("monitor.json"),
    get<WaterIndex>("index.json"),
    get<Summary>("summary.json"),
    get<OccurrenceMeta>("occurrence.json"),
  ]);
  const metas: Array<Omit<Body, "series">> = [
    ...lakesFile.lakes.map((l) => ({ ...l, type: "lake" as const, m: index.lakeMunicipalities[l.id] ?? [] })),
    ...(monitor?.bodies ?? []),
  ];
  // a body whose series file is missing stays listed as "pending" (no satellite series yet), the rest of the page still works
  const bodies = await Promise.all(metas.map(async (b): Promise<Body> => {
    const s = await maybe<BodySeries>(`series/${b.id}.json`);
    return s ? ({ ...b, series: { ...s, type: b.type } } as Body) : ({ ...b, pending: true, series: { id: b.id, label: b.label, type: b.type, scale_m: b.scale_m, outer_km2: 0, months: [] } } as Body);
  }));
  const data: WaterData = { boundaries, bodies, index, summary, occ, worst: false };
  if (new URLSearchParams(location.search).get("worst") === "1") addWorstCase(data);
  return data;
}

/**
 * Worst-case demo bodies for the stress test (?worst=1): no satellite value at all, a very long name, cloudy all year,
 * a single clear month. Labelled "demo" in the page.
 */
function addWorstCase(d: WaterData) {
  d.worst = true;
  const sk = d.bodies.find((l) => l.id === "skadarsko") ?? d.bodies.find((l) => l.type === "lake");
  if (!sk || !sk.geometry) return;
  const mk = (id: string, label: string, kind: string, dx: number, dy: number, months: MonthRecordX[]) => {
    const g = JSON.parse(JSON.stringify(sk.geometry)) as GeoJSON.Polygon;
    const c = sk.centre;
    g.coordinates = g.coordinates.map((ring) => ring.map((p) => [(p[0] - c[0]) * 0.05 + 19.9 + dx, (p[1] - c[1]) * 0.05 + 42.1 + dy]));
    d.bodies.push({ id, type: "lake", label, kind, region: "demo", area_km2: 1, scale_m: 20, centre: [19.9 + dx, 42.1 + dy], m: [], geometry: g, series: { id, label, type: "lake", scale_m: 20, outer_km2: 0.4, months } });
  };
  const ms = sk.series.months.map((r) => r.m);
  const empty = (why: "oblaci" | "nema_snimaka"): MonthRecordX[] => ms.map((m) => ({ m, ext: null, wf: null, ndci: null, red: null, scenes: 0, sceneExt: 0, sceneNdci: 0, px: 0, why: { ext: why, ndci: why } }));
  mk("demo_prazno", "Jezero bez ijednog satelitskog podatka", "demo", 0, 0, empty("nema_snimaka"));
  mk("demo_oblaci", "Demo jezero pod oblacima cijele godine", "demo", 0.12, 0.05, empty("oblaci"));
  const one = empty("oblaci");
  one[one.length - 3] = { m: one[one.length - 3].m, ext: 0.2, wf: 0.5, ndci: -0.05, red: 0.03, scenes: 2, sceneExt: 1, sceneNdci: 1, px: 40, why: {} };
  mk("demo_dugo", "Demo jezero s veoma dugim imenom koje se mora prelomiti u dva ili tri reda na uskom ekranu", "retenciono jezero kod vodoprivredne akumulacije", -0.12, 0.05, one);
}
