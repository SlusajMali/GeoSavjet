import area from "@turf/area";
import intersect from "@turf/intersect";
import pointOnFeature from "@turf/point-on-feature";
import { featureCollection } from "@turf/helpers";
import type { Feature, MultiPolygon, Polygon } from "geojson";

type Area = Polygon | MultiPolygon;

export interface ParcelHit {
  broj: string;
  ko: string;
  opstina: string;
  overlapHa: number;
  shareOfZone: number;
  shareOfParcel: number;
  point: { lat: number; lng: number };
  link: string;
}

/** emapa.me share link; 19269 is the fixed magic number, zoom defaults to 18. */
export function emapaParcelLink(p: { lat: number; lng: number; broj?: string | number; zoom?: number }): string {
  const raw = ["19269", Math.round(p.lat * 1e6), Math.round(p.lng * 1e6), p.zoom ?? 18, ...(p.broj === undefined || p.broj === "" ? [] : [p.broj])].join("|"); // id is optional: without it the link only centres the map (recon 2026-12-04)
  const s = btoa(String.fromCharCode(...new TextEncoder().encode(raw)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  return `https://emapa.me/?s=${s}`;
}

const MIN_OVERLAP_M2 = 100;

export function topParcels(zone: Area, parcels: Feature<Area>[], n = 5): ParcelHit[] {
  const zoneM2 = area({ type: "Feature", properties: {}, geometry: zone });
  const hits: (ParcelHit & { m2: number })[] = [];
  for (const parcel of parcels) {
    let inter;
    try {
      inter = intersect(featureCollection([{ type: "Feature" as const, properties: {}, geometry: zone }, parcel]));
    } catch {
      continue; // shortcut: invalid parcel geometry is skipped, upgrade if tiles show many
    }
    if (!inter) continue;
    const m2 = area(inter);
    if (m2 < MIN_OVERLAP_M2) continue;
    const pt = pointOnFeature(inter).geometry.coordinates;
    const props = parcel.properties ?? {};
    const broj = String(props.Broj_parcele ?? "");
    const point = { lat: pt[1], lng: pt[0] };
    hits.push({
      broj,
      ko: String(props["Katastarska_opština"] ?? ""),
      opstina: String(props["Opština"] ?? ""),
      overlapHa: m2 / 1e4,
      shareOfZone: m2 / zoneM2,
      shareOfParcel: m2 / area(parcel),
      point,
      link: emapaParcelLink({ ...point, broj }),
      m2,
    });
  }
  return hits
    .sort((a, b) => b.m2 - a.m2)
    .slice(0, n)
    .map(({ m2: _m2, ...h }) => h);
}
