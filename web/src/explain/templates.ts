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

/** Crops scored only on global FAO ECOCROP ranges (crops.json "basis": "ecocrop"); must match the shipped index.json (test). */
export const ECOCROP_LABELS: ReadonlySet<string> = new Set(["Trešnja", "Kajsija", "Orah", "Lijeska", "Smokva", "Nar", "Mandarina"]);
export const ECOCROP_NOTE =
  "Ocjena se oslanja na opšte raspone FAO ECOCROP za cijeli svijet, uz hlađenje, mraz i otpornost na zimu iz drugih izvora. U Crnoj Gori nismo imali ucrtane zasade ove kulture na kojima bismo model provjerili, pa ocjena nije validirana.";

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
}

export function summaryLine(i: SummaryInput): string {
  return (
    `${zonesPhrase(i.count)} za ${cropAfterZa(i.cropId)} u opštini ${i.municipality}. ` +
    `Najbolje: ${formatArea(i.bestAreaM2)}, ocjena ${Math.round(i.bestScore)}`
  );
}

export interface NoZonesInput {
  cropId: string;
  municipality: string;
  nearest: string | null;
}

export function noZonesLine(i: NoZonesInput): string {
  const head = `U opštini ${i.municipality} nema područja pogodnih za ${cropAfterZa(i.cropId)}`;
  return i.nearest
    ? `${head}. Najbliža opština sa pogodnim područjima: ${i.nearest}.`
    : `${head}, a nijedna opština nema pogodnih područja za ovu kulturu.`;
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

export type FactorLevel = "dobro" | "uslovno" | "slabo";

export interface FactorRow {
  key: string;
  label: string;
  value: number; // 0..1
  level: FactorLevel;
}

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

/** Said on every crop result: why tree cover is a label and no longer lowers the score. */
export const LAND_COVER_NOTE =
  "Sa satelita se zasad drveća ne razlikuje od šume, pa pokrivač zemljišta više ne obara ocjenu, nego ga samo označimo na području.";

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
