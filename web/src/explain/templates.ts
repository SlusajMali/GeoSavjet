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
  /** km from this municipality's border to the centre of the closest suitable zone (nearest_zone_km) */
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

/** Fixed display order and Bosnian names of the factors the Python build reports per zone. */
const FACTORS: [key: string, label: string][] = [
  ["elevation", "Nadmorska visina"],
  ["slope", "Nagib terena"],
  // land cover is no longer a factor (owner decision 2026-11-10): see zoneLabels and LAND_COVER_NOTE
  ["cold", "Zimske temperature"],
  ["warmth", "Temperatura u sezoni rasta"],
  ["precip", "Godišnje padavine"],
  ["humidity", "Vlažnost vazduha"],
  // added 2026-11-18: ERA5-Land 1991-2020 (frost, chill, warmth) and SoilGrids (soil, a modelled estimate)
  ["frost", "Zaštita od kasnog mraza"],
  ["chill", "Zimsko hlađenje"],
  ["gdd", "Toplotna suma sezone"],
  ["soil", "Kiselost zemljišta (procjena)"],
  ["aspect", "Izloženost suncu"],
  ["ndvi", "Stanje vegetacije (satelit)"],
];

/**
 * Band shown instead of an exact number: the FAO class of the index (model v2, scoring.py CLASS_INDEX_EDGES): S1 above 75,
 * S2 from 50, S3 from 25, N below, on the rounded score as the build. A cell's real class can be lower (worst factor):
 * where the class file is loaded, explain/classes classBand wins.
 */
export function scoreBand(score: number): string {
  const s = Math.round(score);
  return s > 75 ? "vrlo pogodno" : s >= 50 ? "pogodno uz ograničenja" : s >= 25 ? "manje pogodno" : "nepogodno";
}

/** A point without a score: a building or public green says so in one line (a building wins), everything else lists what it can be. */
export function noScoreText(publicGreen: boolean, built = false): { title: string; text: string | null } {
  if (built) return { title: "Zgrada ili izgrađeno zemljište, ovdje se ne sadi.", text: null };
  return publicGreen
    ? { title: "Javna površina, ovdje se ne sadi.", text: null }
    : { title: "Za ovu tačku nema procjene", text: "Tačka je more, jezero, močvara, izgrađeno zemljište, nepristupačan kanjon ili je van opštine." };
}

/** A factor at the top of its range reads "u rasponu"; only limiting factors keep a percentage. */
export const IN_RANGE = 0.995;

export type FactorLevel = "dobro" | "uslovno" | "slabo";

export interface FactorRow {
  key: string;
  label: string;
  value: number; // 0..1
  level: FactorLevel;
}

/** "15. marta", "1. aprila" or "15. aprila" for the configured late-frost window (late_frost_0315 / 0401 / 0415). */
export function frostDate(key: string): string {
  return key === "late_frost_0415" ? "15. aprila" : key === "late_frost_0315" ? "15. marta" : "1. aprila";
}

export function frostCapText(pct: number, maxScore: number, key: string): string {
  return `Kasni mraz poslije ${frostDate(key)} pogađa ovo mjesto u ${pct} % godina (prosjek 1991. do 2020.), pa je ocjena ograničena na ${maxScore}: u takvim godinama mraz može oštetiti cvijet.`;
}

/** Zone card line for a crop with a late-frost cap (pct = zone mean of late frost after 1 April, % of years). */
export function frostZoneText(pct: number, minShare: number, maxScore: number, key: string): string {
  return `Kasni mraz poslije ${frostDate(key)}: u oko ${Math.round(pct)} % godina. Gdje pogađa u ${Math.round(minShare * 100)} % godina ili više, ocjena je ograničena na ${maxScore}.`;
}

/** v1 factor means (0..1) as labelled rows; model v2 zones use explain/classes ratingRows. */
export function factorRows(means: Record<string, number | null>): FactorRow[] {
  const rows: FactorRow[] = [];
  for (const [key, label] of FACTORS) {
    const value = means[key];
    if (value === null || value === undefined) continue;
    rows.push({ key, label, value, level: value >= 0.8 ? "dobro" : value >= 0.5 ? "uslovno" : "slabo" });
  }
  return rows;
}

export function confidenceText(level: "visoka" | "srednja" | "niska"): string {
  switch (level) {
    case "visoka":
      return "Pouzdanost: visoka. Područje je veliko, a satelit ga je snimio mnogo puta.";
    case "srednja":
      return "Pouzdanost: srednja. Područje je manje ili je rjeđe snimljeno.";
    case "niska":
      return "Pouzdanost: niska. Područje je vrlo malo ili ima malo čistih snimaka, obavezno provjerite na terenu.";
  }
}

/** A zone carries the tree label when at least this share of its cells is WorldCover tree cover. */
export const TREE_FLAG_SHARE = 0.3;

/** Said on every crop result: the forest rule (owner 2026-12-07, all 14 crops; plantations and CORINE 221-223, 242, 243 keep their grade). */
export const LAND_COVER_NOTE =
  "Gdje preovladava šuma, mjesto je najviše manje pogodno, jer bi prije sadnje trebalo krčenje. Postojeći voćnjaci, vinogradi i maslinjaci zadržavaju svoju ocjenu, iako ih satelit vidi kao drveće.";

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

/** Days since 1970-01-01 -> "31. 8. 2026." */
export function formatDay(days: number): string {
  const d = new Date(days * 86_400_000);
  return `${d.getUTCDate()}. ${d.getUTCMonth() + 1}. ${d.getUTCFullYear()}.`;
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
