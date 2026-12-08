// Fixed Bosnian text templates (Latin script, ijekavica). Nothing here is AI: a later Claude + RAG
// call can replace this module behind the same functions.

/** The crop as it appears after "za" (accusative). */
const CROP_AFTER_ZA: Record<string, string> = {
  vinova_loza: "vinovu lozu",
  maslina: "maslinu",
  jabuka: "jabuku",
  sljiva: "šljivu",
  kruska: "krušku",
  dunja: "dunju",
  breskva: "breskvu",
  tresnja: "trešnju",
  kajsija: "kajsiju",
  orah: "orah",
  lijeska: "lijesku",
  smokva: "smokvu",
  nar: "nar",
  mandarina: "mandarinu",
};

export function cropAfterZa(cropId: string): string {
  return CROP_AFTER_ZA[cropId] ?? cropId;
}

function withThousands(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

/** 12 ha, 3,4 ha, 2.800 m² - decimal comma, dot between thousands. */
export function formatArea(m2: number): string {
  const ha = m2 / 10000;
  if (ha >= 10) return `${Math.round(ha)} ha`;
  if (ha >= 1) return `${(Math.round(ha * 10) / 10).toString().replace(".", ",")} ha`;
  return `${withThousands(Math.round(m2 / 100) * 100)} m²`;
}

/** Bosnian number agreement: 1, 21 -> singular; 2-4, 22-24 -> "područja pogodna"; the rest -> "područja pogodnih". */
function zonesPhrase(n: number): string {
  const last = n % 10;
  const lastTwo = n % 100;
  const num = withThousands(n);
  if (last === 1 && lastTwo !== 11) return `${num} područje pogodno`;
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) return `${num} područja pogodna`;
  return `${num} područja pogodnih`;
}

export interface SummaryInput {
  cropId: string;
  municipality: string;
  count: number;
  bestAreaM2: number;
  bestScore: number;
  /** model v2: class of the best zone; its band wins over the score band */
  bestClass?: "S1" | "S2" | null;
}

const ZONE_BAND = { S1: "vrlo pogodno", S2: "pogodno uz ograničenja" } as const;

export function summaryLine(i: SummaryInput): string {
  return (
    `${zonesPhrase(i.count)} za ${cropAfterZa(i.cropId)} u opštini ${i.municipality}. ` +
    `Najbolje: ${formatArea(i.bestAreaM2)}, ${i.bestClass ? ZONE_BAND[i.bestClass] : scoreBand(i.bestScore)}`
  );
}

export interface NoZonesInput {
  cropId: string;
  municipality: string;
  nearest: string | null;
  /** km from this municipality's border to the edge of the closest suitable zone, straight line (nearest_zone_km) */
  nearestKm?: number | null;
  /** true only when the data says no opština has a zone of this crop (no_zones_anywhere) */
  noneAnywhere?: boolean;
  /** model v2: class of the nearest zone (nearest_kind); absent or null keeps the plain "pogodno područje" */
  nearestKind?: "S1" | "S2" | null;
}

/** "Najbliže pogodno područje", or with the class of the nearest zone (model v2). */
function nearestPhrase(kind: "S1" | "S2" | null | undefined): string {
  return kind === "S1" ? "Najbliže vrlo pogodno područje" : kind === "S2" ? "Najbliže područje pogodno uz ograničenja" : "Najbliže pogodno područje";
}

/** "49 km", "2,5 km", "manje od 1 km" */
export function nearKm(km: number): string {
  return km < 1 ? "manje od 1 km" : `${km < 10 ? km.toFixed(1).replace(".", ",") : Math.round(km)} km`;
}

function kmPhrase(km: number): string {
  return km < 1 ? nearKm(km) : `oko ${nearKm(km)}`;
}

export function noZonesLine(i: NoZonesInput): string {
  const head = `U opštini ${i.municipality} nema područja pogodnih za ${cropAfterZa(i.cropId)}`;
  if (!i.nearest && i.noneAnywhere) return `${head}, a nijedna opština nema pogodnih područja za ovu kulturu.`;
  if (!i.nearest) return `${head}. Najbližu opštinu sa pogodnim područjima nismo uspjeli odrediti.`;
  if (i.nearestKm == null) {
    return i.nearestKind ? `${head}. ${nearestPhrase(i.nearestKind)} je u opštini ${i.nearest}.` : `${head}. Najbliža opština sa pogodnim područjima: ${i.nearest}.`;
  }
  return (
    `${head}. ${nearestPhrase(i.nearestKind)} je u opštini ${i.nearest}, ${kmPhrase(i.nearestKm)} vazdušnom linijom.`
  );
}

// ---- popup texts -------------------------------------------------------------------------------

/**
 * Band shown instead of an exact number: the FAO class of the index (model v2, scoring.py CLASS_INDEX_EDGES): S1 above 75,
 * S2 from 50, S3 from 25, N below, on the rounded score as the build. A cell's real class can be lower (worst factor):
 * where the class file is loaded, explain/classes classBand wins.
 */
export function scoreBand(score: number): string {
  const s = Math.round(score);
  return s > 75 ? "vrlo pogodno" : s >= 50 ? "pogodno uz ograničenja" : s >= 25 ? "manje pogodno" : "nepogodno";
}

/** A point without a score that no mask reason explains. */
export const NO_SCORE = { title: "Za ovu tačku nema procjene", text: "Tačka je more, jezero, močvara, izgrađeno zemljište, nepristupačan kanjon ili je van opštine." };

export type FactorLevel = "dobro" | "uslovno" | "slabo";

export interface FactorRow {
  key: string;
  label: string;
  value: number; // 0..1
  level: FactorLevel;
}

/** A zone carries the tree label when at least this share of its cells is WorldCover tree cover. */
export const TREE_FLAG_SHARE = 0.3;

export interface ZoneLabel {
  kind: "trees" | "osm";
  title: string;
  text: string;
}

const pctText = (v: number) => `${Math.round(v * 100)} %`;

/** Labels for a zone from the shares the Python build adds (tree_share, osm_plantation_share). They never change the score. */
export function zoneLabels(z: { tree_share?: number | null; osm_plantation_share?: number | null }): ZoneLabel[] {
  const out: ZoneLabel[] = [];
  if (typeof z.tree_share === "number" && z.tree_share >= TREE_FLAG_SHARE) {
    out.push({
      kind: "trees",
      title: "Provjeri na terenu: satelit ovdje vidi drveće (šumu ili postojeći zasad).",
      text: `Oznaku stavljamo kad je bar ${pctText(TREE_FLAG_SHARE)} područja pod drvećem, a ovdje je to ${pctText(z.tree_share)}. Pogledajte na licu mjesta da li je to šuma ili zasad koji već raste.`,
    });
  }
  if (typeof z.osm_plantation_share === "number" && z.osm_plantation_share > 0) {
    out.push({
      kind: "osm",
      title: "Postojeći zasad (OSM, stvarni podaci)",
      text: "Dio ovog područja je u OpenStreetMap-u ucrtan kao voćnjak, maslinjak ili vinograd. Ocjenu zbog toga ne dižemo, samo vam javljamo da tu već neko gaji.",
    });
  }
  return out;
}

/** Shown in every popup: honest limits of a satellite-and-terrain estimate. */
export const CANNOT_SEE: string[] = [
  "Kvalitet, dubinu i kiselost zemljišta",
  "Navodnjavanje i dostupnost vode",
  "Mrazne džepove u dolinama i uvalama",
  "Vlasništvo i zakonska ograničenja",
  "Stanje i starost postojećeg zasada",
  "Razliku između šume i maslinjaka ili voćnjaka",
];
