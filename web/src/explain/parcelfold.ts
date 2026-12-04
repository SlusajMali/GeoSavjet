// "Parcele u ovoj zoni": formatting and loading for the fold in the zone advice popup. Data: public/data/parcele/{opstina}.geojson
// (data-prep/scripts/31_emapa_parcel_tiles.py). The fold only ever shows what that file holds; no file or no overlap says so.
import bbox from "@turf/bbox";
import type { Feature, FeatureCollection, MultiPolygon, Polygon } from "geojson";
import { dataUrl } from "../data/fetchData";
import { emapaParcelLink, topParcels, type ParcelHit } from "../analysis/parcels";

type Area = Polygon | MultiPolygon;
export type ParcelState = { kind: "hits"; hits: ParcelHit[] } | { kind: "none"; link: string };

export const PARCELS_NONE = "Za ovo područje parcele još nemamo.";
export const PARCELS_NONE_HINT = "Zonu možete provjeriti i direktno na eMapi.";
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

const cache = new Map<string, Promise<Feature<Area>[] | null>>();

/** One request per municipality; null = no file (404). A network or parse error is not cached, so "Pokušaj ponovo" asks again. */
function loadFile(slug: string, get: typeof fetch): Promise<Feature<Area>[] | null> {
  let p = cache.get(slug);
  if (!p) {
    p = get(dataUrl(`/data/parcele/${slug}.geojson`)).then(async (r) => {
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const fc = (await r.json()) as FeatureCollection;
      if (fc?.type !== "FeatureCollection" || !Array.isArray(fc.features)) throw new Error("bad file");
      return fc.features as Feature<Area>[];
    });
    p.catch(() => cache.delete(slug));
    cache.set(slug, p);
  }
  return p;
}

/** Throws on network or parse errors. A server answering 200 with an HTML page (dev fallback for a missing file) fails to parse, so it throws too; only a real 404 means "no file". */
export async function loadParcelState(slug: string, zone: MultiPolygon, get: typeof fetch = fetch): Promise<ParcelState> {
  const feats = await loadFile(slug, get);
  const hits = feats ? topParcels(zone, feats) : [];
  if (hits.length) return { kind: "hits", hits };
  const [w, so, e, n] = bbox(zone);
  const link = emapaParcelLink({ lat: (so + n) / 2, lng: (w + e) / 2, zoom: 16 });
  return { kind: "none", link };
}

export const clearParcelCache = () => cache.clear();
