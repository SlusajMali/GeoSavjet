// Loads the Poslovna lokacija data files from public/data (all static, no API, no keys).
import { addStreets, addSupply, decodeFeatures, type FeatureSet, type LocationConfig, type PresenceModel, type RawFeatures, type Streets, type Supply } from "../../analysis/location";
import type { Boundaries } from "../../data/extras";
import { fetchData } from "../../data/fetchData";

const url = (file: string) => `${import.meta.env.BASE_URL}data/location/${file}`;

async function getJson<T>(file: string): Promise<T> {
  const res = await fetchData(url(file));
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

/** `blocks`: opštine held out together in the presence cross-validation (validation.json) */
export interface Validation { built: string; blocks?: string[][]; types: Record<string, Record<string, unknown>> }

/** Official supply lists (supply.json); the page still works without them, with OSM only and the ranking gate off. */
export const loadSupply = () => once("supply", () => getJson<Supply>("supply.json").catch(() => null));
/** Fitted presence model of kafić, restoran, market (presence.json); without it those types show no ranking. */
const loadPresence = () => once("presence", () => getJson<PresenceModel>("presence.json").catch(() => null));
/** The config with the official supply and the presence model attached, so the scoring worker receives all in one object. */
export const loadConfig = () => once("config", async (): Promise<LocationConfig> => ({ ...(await getJson<LocationConfig>("config.json")), supply: (await loadSupply()) ?? undefined, presence: (await loadPresence()) ?? undefined }));
/** The 25 current opštine (OpenStreetMap), not the older 23-unit file the other pages use. */
export const loadMunicipalities = (): Promise<Boundaries> => once("boundaries", () => getJson<Boundaries>("municipalities.json"));
export const loadValidation = () => once("validation", () => getJson<Validation>("validation.json"));
export const loadPoints = () => once("points", () => getJson<Points>("points.json"));
export const loadRoads = () => once("roads", () => getJson<Roads>("roads.json"));

/** Res 8 is one file for the whole country, res 9 is one file per opština (with about 4 km of neighbouring cells). */
export function loadFeatures(res: 8 | 9, slug: string | null): Promise<FeatureSet> {
  const streets = (f: string) => getJson<Streets>(f).catch(() => null);
  if (res === 9 && slug) return once(`r9:${slug}`, async () => addStreets(addSupply(decodeFeatures(await getJson<RawFeatures>(`features_r9/${slug}.json`)), await loadSupply()), await streets(`streets_r9/${slug}.json`)));
  return once("r8", async () => addStreets(addSupply(decodeFeatures(await getJson<RawFeatures>("features_r8.json")), await loadSupply()), await streets("streets_r8.json")));
}
