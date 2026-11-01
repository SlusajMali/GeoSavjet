// Loaders and shapes of the Voda page data (all static files under public/data/water).
import type { LakeSeries } from "../../analysis/water";
import { loadBoundaries, type Boundaries } from "../../data/extras";

export interface LakeMeta {
  id: string;
  label: string;
  kind: string;
  region: string;
  area_km2: number;
  scale_m: number;
  centre: [number, number];
  geometry: GeoJSON.Polygon;
}
export interface MuniStat {
  rivers_km: number;
  streams_km: number;
  bodies: number;
  reservoirs: number;
  wetlands_km2: number;
  lakes: string[];
}
export interface RiverEntry {
  n: string;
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
  excluded: { id: string; reason: string }[];
}
export interface OccurrenceMeta {
  bounds: [number, number, number, number];
}
export interface WaterData {
  boundaries: Boundaries;
  lakes: LakeMeta[];
  series: Map<string, LakeSeries>;
  index: WaterIndex;
  summary: Summary;
  occ: OccurrenceMeta;
  /** true when the worst-case demo data is mixed in (?worst=1) */
  worst: boolean;
}

const base = () => new URL(`${import.meta.env.BASE_URL}data/water/`, location.href).href;
export const waterUrl = (file: string) => base() + file;

async function get<T>(file: string): Promise<T> {
  const res = await fetch(waterUrl(file));
  if (!res.ok) throw new Error(`Ne mogu učitati ${file} (${res.status})`);
  return (await res.json()) as T;
}

export async function loadWater(): Promise<WaterData> {
  const [boundaries, lakesFile, index, summary, occ] = await Promise.all([
    loadBoundaries(),
    get<{ lakes: LakeMeta[] }>("lakes.json"),
    get<WaterIndex>("index.json"),
    get<Summary>("summary.json"),
    get<OccurrenceMeta>("occurrence.json"),
  ]);
  const lakes = lakesFile.lakes;
  const list = await Promise.all(lakes.map((l) => get<LakeSeries>(`series/${l.id}.json`)));
  const series = new Map(list.map((s) => [s.id, s]));
  const data: WaterData = { boundaries, lakes, series, index, summary, occ, worst: false };
  if (new URLSearchParams(location.search).get("worst") === "1") addWorstCase(data);
  return data;
}

/**
 * Worst-case demo lakes for the stress test (?worst=1): a lake without any satellite value, a very long name,
 * a lake with only cloudy months and one with a single clear month. Labelled "demo" in the page.
 */
function addWorstCase(d: WaterData) {
  d.worst = true;
  const sk = d.lakes.find((l) => l.id === "skadarsko")!;
  const mk = (id: string, label: string, kind: string, dx: number, dy: number, months: LakeSeries["months"]) => {
    const g = JSON.parse(JSON.stringify(sk.geometry)) as GeoJSON.Polygon;
    const c = sk.centre;
    const shift = (p: number[]) => [(p[0] - c[0]) * 0.05 + 19.9 + dx, (p[1] - c[1]) * 0.05 + 42.1 + dy];
    g.coordinates = g.coordinates.map((ring) => ring.map(shift));
    d.lakes.push({ id, label, kind, region: "demo", area_km2: 1, scale_m: 20, centre: [19.9 + dx, 42.1 + dy], geometry: g });
    d.series.set(id, { id, label, scale_m: 20, outer_km2: 0.4, months });
  };
  const ms = d.series.get("skadarsko")!.months.map((r) => r.m);
  type Rec = LakeSeries["months"][number];
  const empty = (why: "oblaci" | "nema_snimaka"): Rec[] => ms.map((m) => ({ m, ext: null, wf: null, ndci: null, red: null, scenes: 0, sceneExt: 0, sceneNdci: 0, px: 0, why: { ext: why, ndci: why } }));
  mk("demo_prazno", "Jezero bez ijednog satelitskog podatka", "demo", 0, 0, empty("nema_snimaka"));
  mk("demo_oblaci", "Demo jezero pod oblacima cijele godine", "demo", 0.12, 0.05, empty("oblaci"));
  const one = empty("oblaci");
  one[one.length - 3] = { m: one[one.length - 3].m, ext: 0.2, wf: 0.5, ndci: -0.05, red: 0.03, scenes: 2, sceneExt: 1, sceneNdci: 1, px: 40, why: {} };
  mk("demo_dugo", "Demo jezero s veoma dugim imenom koje se mora prelomiti u dva ili tri reda na uskom ekranu", "retenciono jezero kod vodoprivredne akumulacije", -0.12, 0.05, one);
}
