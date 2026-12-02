// What GEO is told about the visitor's open Moja parcela: crop, municipality, outline and its area, the satellite square
// size and whether zones can be drawn. Read from the parcel saved in this browser; nothing here is invented or estimated
// beyond plain arithmetic on the saved corners. The server (agent/server/handler.ts) accepts only these keys.
import type { SavedParcel } from "../data/parcels";
import { polygonAreaHa } from "../analysis/polygon";
import { STATUS_PARAMS } from "../analysis/cropstatus";
import type { GeoContext } from "./geo";

/** side of one Sentinel-2 square the parcel tools read (map/cropstatus-feed.ts PIXEL_M) */
export const SATELLITE_SQUARE_M = 20;

export interface ParcelGeo {
  /** "ucrtana" or "nije ucrtana" */
  granica: string;
  povrsina_m2?: number;
  /** "0,62 ha" */
  povrsina_ha?: string;
  satelitski_kvadrat: string;
  zone: string;
}

const ha = (x: number) => `${x.toFixed(2).replace(".", ",")} ha`;

export function parcelGeo(p: SavedParcel): ParcelGeo {
  const sq = `${SATELLITE_SQUARE_M} x ${SATELLITE_SQUARE_M} m`;
  if (!p.polygon || p.polygon.length < 3) {
    return {
      granica: "nije ucrtana (dugme \"Označi granice\" ispod naslova Moje parcele)",
      satelitski_kvadrat: `${sq}; bez granice satelit čita samo jedan kvadrat oko tačke parcele`,
      zone: "nema zona dok granica nije ucrtana",
    };
  }
  const a = polygonAreaHa(p.polygon);
  return {
    granica: `ucrtana, ${p.polygon.length} uglova (bijela linija na karti Danas)`,
    povrsina_m2: Math.round(a * 10_000),
    povrsina_ha: ha(a),
    satelitski_kvadrat: sq,
    zone: `zone po kvadratima od ${sq} unutar granice, na karti Danas i u koraku Sezona; manje od ${STATUS_PARAMS.MIN_ZONE_PIXELS} punih kvadrata znači da je parcela premala za zone`,
  };
}

/** GEO context for the open parcel, or undefined when none is open */
export function parcelContext(p: SavedParcel | null | undefined, label: { crop(id: string): string; muni(slug: string): string }): GeoContext | undefined {
  if (!p) return undefined;
  return { crop: label.crop(p.cropId), municipality: label.muni(p.slug), parcel: parcelGeo(p) };
}
