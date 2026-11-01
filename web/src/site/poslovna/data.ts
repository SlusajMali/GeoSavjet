// Loads the Poslovna lokacija data files from public/data (all static, no API, no keys).
import type { FeatureSet, LocationConfig } from "../../analysis/location";
import { loadBoundaries, type Boundaries } from "../../data/extras";
import { decodeFeatureSet, type RawFeatures } from "./model";

const url = (file: string) => `${import.meta.env.BASE_URL}data/location/${file}`;

async function getJson<T>(file: string): Promise<T> {
  const res = await fetch(url(file));
  if (!res.ok) throw new Error(`Ne mogu učitati ${file} (${res.status})`);
  return (await res.json()) as T;
}

export interface Points {
  categories: string[];
  points: Record<string, Array<[number, number, string | null]>>;
}
export interface Roads {
  classes: string[];
  lines: Record<string, Array<Array<[number, number]>>>;
}

const memo = new Map<string, Promise<unknown>>();
function once<T>(key: string, load: () => Promise<T>): Promise<T> {
  let p = memo.get(key) as Promise<T> | undefined;
  if (!p) {
    p = load().catch((e) => {
      memo.delete(key);
      throw e;
    });
    memo.set(key, p);
  }
  return p;
}

export const loadConfig = () => once("config", () => getJson<LocationConfig>("config.json"));
export const loadMunicipalities = (): Promise<Boundaries> => once("boundaries", loadBoundaries);
export const loadPoints = () => once("points", () => getJson<Points>("points.json"));
export const loadRoads = () => once("roads", () => getJson<Roads>("roads.json"));

/** Res 8 is one file for the whole country, res 9 is one file per opština (with a 4 km buffer of neighbours). */
export function loadFeatures(res: 8 | 9, slug: string | null): Promise<FeatureSet> {
  if (res === 9 && slug) return once(`r9:${slug}`, async () => decodeFeatureSet(await getJson<RawFeatures>(`features_r9/${slug}.json`)));
  return once("r8", async () => decodeFeatureSet(await getJson<RawFeatures>("features_r8.json")));
}
