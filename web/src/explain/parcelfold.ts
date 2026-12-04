// "Parcele u ovoj zoni": formatting and loading for the fold in the zone advice popup. Data: public/data/parcele/{opstina}.geojson.gz
// (data-prep/scripts/31_emapa_parcel_tiles.py). The fold only ever shows what that file holds; no file or no overlap says so.
import bbox from "@turf/bbox";
import type { Feature, FeatureCollection, MultiPolygon, Polygon } from "geojson";
import { dataUrl } from "../data/fetchData";
import { gunzip } from "../data/decode";
import { emapaParcelLink, topParcels, type ParcelHit } from "../analysis/parcels";

type Area = Polygon | MultiPolygon;
export type ParcelState = { kind: "hits"; hits: ParcelHit[]; partial: boolean; overlap: boolean } | { kind: "none"; link: string; covered: boolean };

export const PARCELS_NONE = "Za ovo područje parcele još nemamo.";
export const PARCELS_EMPTY = "U ovoj zoni nema katastarskih parcela.";
export const PARCELS_OVERLAP = "Neke parcele se u katastarskim podacima preklapaju, pa zbir procenata može preći 100 %.";
export const PARCELS_NONE_HINT = "Zonu možete provjeriti i direktno na eMapi.";
export const PARCELS_PARTIAL = "Dio ove zone još nemamo, pa spisak nije potpun.";
export const PARCELS_LOADING = "Parcele učitavamo.";
export const PARCELS_DOWN = "Parcele sada ne možemo učitati.";
/** "Pet najvećih preklapanja sa zonom." for 5; fewer says the real count; one parcel needs no note. */
export function parcelsNote(n: number): string | null {
  const w = ["", "", "Dva", "Tri", "Četiri", "Pet"][n];
  return w ? `${w} ${n === 5 ? "najvećih " : ""}preklapanja sa zonom.` : null;
}
export const PARCEL_LINK = "Pogledaj na eMapi";
export const EMAPA_OPEN = "Otvori eMapu (nova kartica)";

const comma = (x: number, d: number) => x.toFixed(d).replace(".", ",");

/** "3,8 ha, 62% zone"; tiny overlaps keep two decimals and "<1%" so nothing reads as 0. */
export function hitLine(h: Pick<ParcelHit, "overlapHa" | "shareOfZone">): string {
  const ha = h.overlapHa < 0.1 ? comma(h.overlapHa, 2) : comma(h.overlapHa, 1);
  const pct = h.shareOfZone * 100 < 1 ? "<1" : String(Math.round(h.shareOfZone * 100));
  return `${ha} ha, ${pct}% zone`;
}

interface ParcelFile { feats: Feature<Area>[]; tiles: Set<string> | null }
const cache = new Map<string, Promise<ParcelFile | null>>();

/** z16 web-mercator tiles ("x/y") that the zone pieces' bounding boxes touch. */
function zoneTiles(zone: MultiPolygon): string[] {
  const n = 2 ** 16;
  const tx = (lng: number) => Math.floor(((lng + 180) / 360) * n);
  const ty = (lat: number) => Math.floor(((1 - Math.log(Math.tan((lat * Math.PI) / 180) + 1 / Math.cos((lat * Math.PI) / 180)) / Math.PI) / 2) * n);
  const out = new Set<string>();
  for (const c of zone.coordinates) {
    const [w, s, e, nn] = bbox({ type: "Polygon", coordinates: [c[0]] });
    for (let x = tx(w); x <= tx(e); x++) for (let y = ty(nn); y <= ty(s); y++) out.add(`${x}/${y}`);
  }
  return [...out];
}

/** One request per municipality; null = no file (404). A network or parse error is not cached, so "Pokušaj ponovo" asks again. */
function loadFile(slug: string, get: typeof fetch): Promise<ParcelFile | null> {
  let p = cache.get(slug);
  if (!p) {
    p = get(dataUrl(`/data/parcele/${slug}.geojson.gz`)).then(async (r) => {
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const fc = JSON.parse(new TextDecoder().decode(await gunzip(await r.arrayBuffer()))) as FeatureCollection; // gunzip passes already-unpacked bytes through
      if (fc?.type !== "FeatureCollection" || !Array.isArray(fc.features)) throw new Error("bad file");
      const cov = (fc as { coverage?: { z?: number; tiles?: unknown } }).coverage;
      const tiles = cov?.z === 16 && Array.isArray(cov.tiles) ? new Set(cov.tiles.map(String)) : null;
      return { feats: fc.features as Feature<Area>[], tiles };
    });
    p.catch(() => cache.delete(slug));
    cache.set(slug, p);
  }
  return p;
}

/** Throws on network or parse errors. A server answering 200 with an HTML page (dev fallback for a missing file) fails to parse, so it throws too; only a real 404 means "no file". */
export async function loadParcelState(slug: string, zone: MultiPolygon, get: typeof fetch = fetch): Promise<ParcelState> {
  const file = await loadFile(slug, get);
  const zt = file?.tiles ? zoneTiles(zone) : [];
  const covered = file?.tiles ? zt.filter((t) => file.tiles!.has(t)).length : 0;
  const hits = file && covered ? topParcels(zone, file.feats) : [];
  if (hits.length) return { kind: "hits", hits, partial: covered < zt.length, overlap: hits.some((h) => h.overlaps) && hits.reduce((s, h) => s + h.shareOfZone, 0) > 1 };
  const [w, so, e, n] = bbox(zone);
  const link = emapaParcelLink({ lat: (so + n) / 2, lng: (w + e) / 2, zoom: 16 });
  return { kind: "none", link, covered: covered > 0 && covered === zt.length };
}

export const clearParcelCache = () => cache.clear();
