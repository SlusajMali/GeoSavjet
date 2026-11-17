import { fetchData } from "./fetchData";

export interface MuniFeature {
  type: "Feature";
  properties: { slug: string; name: string };
  geometry: { type: "Polygon" | "MultiPolygon"; coordinates: number[][][] | number[][][][] };
}

export interface Boundaries {
  type: "FeatureCollection";
  features: MuniFeature[];
}

export interface Advisory {
  note: string;
  contact_url: string;
  municipalities: Record<string, { name: string; centre: string }>;
}

const dataPath = (file: string) => `${import.meta.env.BASE_URL}data/${file}`;

async function getJson<T>(file: string): Promise<T> {
  const res = await fetchData(dataPath(file));
  if (!res.ok) throw new Error(`Ne mogu učitati ${file} (${res.status})`);
  return (await res.json()) as T;
}

export const loadBoundaries = () => getJson<Boundaries>("boundaries.json");
export const loadAdvisory = () => getJson<Advisory>("advisory.json");
