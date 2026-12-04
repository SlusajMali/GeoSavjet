// Bosnian lines for the satellite crop status. What the picture shows only: no fertiliser, no product, no dose.
import type { Compass } from "../analysis/cropstatus";
import { dmy } from "../analysis/waterlive";
import { plural } from "./location-text";

export const ZONE_LABEL = ["", "slabije od prosjeka parcele", "kao prosjek", "jače od prosjeka parcele"] as const;
export const NO_CLEAR_SCENE = "Za ovu parcelu nema snimka bez oblaka u zadnje vrijeme, pa nemamo stvarne podatke.";
export const DROUGHT_LINE = "Znak sušnog stresa: voda u listu je niža nego prošle godine u isto doba, a posljednjih 30 dana je palo malo kiše. Ovo je procjena.";

// ---- Moja parcela: zone map and Sezona (ui/mp-zones.ts)

export const ZONE_TITLE = "Zelenilo prema prosjeku parcele";
const SIDE: Record<Compass, string> = { n: "sjeverni", ne: "sjeveroistočni", e: "istočni", se: "jugoistočni", s: "južni", sw: "jugozapadni", w: "zapadni", nw: "sjeverozapadni" };
const ha = (n: number) => n.toFixed(1).replace(".", ",");
const num = (n: number) => n.toFixed(2).replace(".", ",");
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export const ZONE_PANEL_TITLE = "Zone unutar parcele";

export function zoneHeadline(weak: Compass | null, strong: Compass | null): string {
  if (weak && strong) return `${cap(SIDE[weak])} dio parcele je slabiji od prosjeka, ${SIDE[strong]} je jači.`;
  if (weak) return `${cap(SIDE[weak])} dio parcele je slabiji od prosjeka.`;
  if (strong) return `${cap(SIDE[strong])} dio parcele je jači od prosjeka.`;
  return "Zelenilo se po parceli razlikuje, ali ne po jednoj strani.";
}

export function zoneBody(weak: Compass | null): string {
  const base = "Zelenilo je mjereno po kvadratima od 20 m i poređeno sa prosjekom ove parcele.";
  return weak ? `${base} Prvo provjerite ${SIDE[weak]} dio.` : base;
}

export function zoneCaption(date: string, weak: Compass | null, strong: Compass | null): string {
  const side = weak ? ` ${cap(SIDE[weak])} dio je slabiji od prosjeka parcele.` : strong ? ` ${cap(SIDE[strong])} dio je jači od prosjeka parcele.` : "";
  return `Zelenilo po kvadratima od 20 m, snimak ${dmy(date)}${side}`;
}

/** Plain lines for every state without a zone map: title and body. */
export const ZONE_STATES = {
  loading: { title: "Tražimo snimak bez oblaka", body: "Čitamo satelitske snimke za vašu parcelu, to može potrajati pola minute." },
  search: { title: "Satelitski podaci nisu dostupni", body: "Servis sa snimcima trenutno ne odgovara. Pokušajte ponovo za nekoliko minuta." },
  allFailed: { title: "Snimci se nisu učitali", body: "Snimke za vašu parcelu nismo uspjeli pročitati. Pokušajte ponovo za nekoliko minuta." },
  noScene: { title: "Nema snimka bez oblaka", body: NO_CLEAR_SCENE },
  uniform: { title: "Ujednačena parcela", body: "Zelenilo se po parceli ne razlikuje mnogo, pa zone ne bi ništa rekle. Prikazujemo samo prosjek." },
  noValue: { title: "Snimak bez izračunatog zelenila", body: "Snimak postoji, ali zelenilo na njemu nismo mogli izračunati, pa zone ne prikazujemo." },
  offSeason: { title: "Nema snimka za zone", body: "Zone računamo iz snimaka bez oblaka od aprila do oktobra, a za ovu parcelu takav snimak trenutno nema." },
  point: { title: "Zone traže granice parcele", body: "Za zone je potrebna ucrtana granica parcele. Bez nje čitamo samo jednu tačku." },
} as const;

export function tooSmallState(areaHa: number, minHa: number): { title: string; body: string } {
  return areaHa < minHa
    ? { title: "Parcela je premala za zone", body: `Za zone treba bar ${ha(minHa)} ha, a ova ima ${ha(areaHa)} ha. Dodajte uglove ili pogledajte prosjek.` }
    : { title: "Parcela je premala za zone", body: "Premalo punih kvadrata od 20 m stane unutar granica. Dodajte uglove ili pogledajte prosjek." };
}

export const SEASON_TITLE = "Sezona";
export const SEASON_NONE = "Nema dovoljno snimaka bez oblaka za grafikon zelenila.";
export const SERIES_LEGEND = { now: "Zadnjih 12 mjeseci", before: "Godinu ranije" } as const;

export function seasonHeadline(c: { now: number; before: number | null }): string {
  if (c.before === null) return `Zelenilo parcele je sada ${num(c.now)}. Za isto doba prošle godine nemamo snimak.`;
  const d = c.now - c.before;
  if (Math.abs(d) < 0.03) return `Zelenilo parcele je slično kao lani u isto doba, ${num(c.now)} prema ${num(c.before)}.`;
  return `Zelenilo parcele je ${d > 0 ? "veće" : "manje"} nego lani u isto doba, ${num(c.now)} prema ${num(c.before)}.`;
}

export function lastSceneLine(date: string, today: string): string {
  const days = Math.max(0, Math.round((Date.parse(today) - Date.parse(date)) / 86_400_000));
  return `Zadnji snimak bez oblaka: ${dmy(date)} (${days ? `prije ${days} ${plural(days, "dan", "dana", "dana")}` : "danas"}).`;
}

/** Credit under the zone map; the map style has no attribution slot for an image layer. */
export const SENTINEL_CREDIT = (year: string) => `Contains modified Copernicus Sentinel data ${year}.`;

// ---- Moja parcela "Gdje saditi" (ui/mp-plant.ts): the same 20 m cells over past growing seasons

export const PLANT_TITLE = "Gdje saditi na vašoj parceli";
const SEASONS_WORD = ["", "jednu sezonu", "dvije sezone", "tri sezone"];
const seasonsWord = (n: number) => SEASONS_WORD[n] ?? `${n} sezona`;
const haCells = (n: number) => (n * 0.04).toFixed(1).replace(".", ","); // one 20 m cell = 0,04 ha

export function plantVerdict(nYears: number, best: number): string {
  return best
    ? `Sadite tamo gdje je plavo: ${seasonsWord(nYears)} zaredom zelenilo je tu bilo najjače.`
    : `Nijedan dio parcele nije bio najzeleniji u svakoj od ${nYears} sezone, pa karta ne pokazuje jedno sigurno mjesto za sadnju.`;
}
const edge = (side: Compass | null) => (side ? `, najviše uz ${SIDE[side].replace(/i$/, "u")} ivicu` : "");
const cells = (n: number) => `${n} ${plural(n, "kvadrat", "kvadrata", "kvadrata")}, ${haCells(n)} ha`;
export const plantBestLine = (n: number, side: Compass | null) => `Najjače: ${cells(n)}${edge(side)}`;
export const plantWeakLine = (n: number, side: Compass | null) => `Najslabije: ${cells(n)}${edge(side)}`;
export const PLANT_ALL = "Cijela parcela, prosjek";
export const PLANT_CANT = "da li je slabije mjesto put, staza, kamen ili lošija zemlja. Obiđite ga prije sadnje.";
export const plantLegend = (years: string[], one: string | null) => one ? `Zelenilo u odnosu na prosjek parcele, sezona ${one}` : `Zelenilo u odnosu na prosjek parcele, ${years[0]} do ${years[years.length - 1]}`;
export const plantKey = (nYears: number) => `najjače ${nYears === 3 ? "sve tri sezone" : nYears === 2 ? "obje sezone" : `svih ${nYears} sezona`}`;
export const plantAllButton = (nYears: number) => (nYears === 3 ? "Tri sezone" : nYears === 2 ? "Dvije sezone" : `${nYears} sezona`);
export const plantSceneLine = (scenes: number, first: string, last: string) => `${scenes} ${plural(scenes, "snimak", "snimka", "snimaka")}, ${Number(first.slice(8, 10))}. ${Number(first.slice(5, 7))}. do ${Number(last.slice(8, 10))}. ${Number(last.slice(5, 7))}.`;
/** Plain lines for every state without season zones. */
export const PLANT_STATES = {
  point: "Nacrtajte granicu svoje zemlje na karti iznad, pa vam pokazujemo koji je dio parcele bio najzeleniji u prošlim sezonama.",
  few: "Za vašu granicu nemamo dovoljno vedrih snimaka iz prošlih sezona (april do oktobar), pa ovo ne vidimo.",
} as const;
