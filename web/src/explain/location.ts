// Fixed Bosnian text templates for Poslovna lokacija (Latin script, ijekavica). Nothing here is AI: a later
// Claude + RAG call (GEO Savjetnik) can replace this module behind the same function.
import type { Band, BusinessType, Confidence, Place } from "../analysis/location";
import { distText, kmText, numText, plural, round10 } from "./location-text";

export type DataLabel = "stvarni podaci" | "procjena";

export interface PlaceExplanation {
  headline: string;
  /** the one message of the type: residents (children) per place here and what is typical in the opština */
  lead: string;
  /** short facts, each with its label; `info` = shown as information only */
  lines: Array<{ text: string; label: DataLabel; info?: boolean }>;
  confidence: string;
  cannotSee: string[];
}

/** [one place, two to four, five or more, "na jednu/jedan ...", "nijedne/nijednog ..."] */
const PLACE_WORDS: Record<string, [string, string, string, string, string]> = {
  pharmacy: ["apoteka", "apoteke", "apoteka", "na jednu apoteku", "nijedne apoteke"],
  cafe: ["kafić ili bar", "kafića ili bara", "kafića i barova", "na jedan kafić ili bar", "nijednog kafića ni bara"],
  restaurant: ["restoran", "restorana", "restorana", "na jedan restoran", "nijednog restorana"],
  supermarket: ["market", "marketa", "marketa", "na jedan market", "nijednog marketa"],
  post_office: ["pošta", "pošte", "pošta", "na jednu poštu", "nijedne pošte"],
  primary_school: ["osnovna škola", "osnovne škole", "osnovnih škola", "na jednu osnovnu školu", "nijedne osnovne škole"],
};
const FALLBACK: [string, string, string, string, string] = ["mjesto", "mjesta", "mjesta", "na jedno mjesto", "nijednog mjesta"];
export const wordsOf = (t: BusinessType) => PLACE_WORDS[Object.keys(t.competitors)[0]] ?? FALLBACK;

const INFO_LABEL: Record<string, string> = { clinic: "Ambulante, domovi zdravlja i bolnice" };

export const BAND_TEXT: Record<Band, string> = {
  top: "među 10 % najboljih mjesta u opštini",
  mid: "u boljih 40 % opštine",
  low: "ispod boljih 40 % opštine",
};

const OFFICIAL_LIST: Record<string, string> = {
  pharmacy: "službenog spiska Montefarma",
  post_office: "spiska poslovnica Pošte Crne Gore",
  primary_school: "spiska osnovnih škola za 2025/26",
};

const COMMON_CANNOT_SEE = [
  "Cijenu i dostupnost lokala ili zemljišta za zakup ili kupovinu.",
  "Broj prolaznika i saobraćaj, jer nemamo brojanje.",
  "Koliko ljudi troše i da li bi posao donio zaradu, jer za to nema slobodnih podataka.",
  "Sezonske promjene, na primjer turiste ljeti.",
  "Mjesta koja nisu upisana u OpenStreetMap.",
];

const EXTRA_CANNOT_SEE: Record<string, string[]> = {
  apoteka: ["Privatne apoteke koje nisu upisane u OpenStreetMap; državne (Montefarm) smo dodali sa službenog spiska.", "Uslove za otvaranje apoteke: Crna Gora, koliko smo našli, nema propisanu minimalnu udaljenost između apoteka, ali to provjerite kod Ministarstva zdravlja."],
  skola: ["Planove opštine i Ministarstva prosvjete, vlasništvo zemljišta i put kojim djeca stvarno idu do škole.", "Koliko je učenika u kojoj školi, jer službeni spisak nema koordinate."],
  posta: ["Ugovorne šaltere u prodavnicama i nove poslovnice koje nisu upisane u OpenStreetMap."],
};

const letter = (rank: number) => String.fromCharCode(64 + rank);

/** "oko 3.400 stanovnika" or "oko 120 djece" */
export function peopleText(n: number, demand: "pop" | "kids"): string {
  const r = round10(n);
  return demand === "kids" ? `oko ${numText(r, 0)} ${plural(r, "dijete", "djeteta", "djece")} od 6 do 14 godina` : `oko ${numText(r, 0)} ${plural(r, "stanovnik", "stanovnika", "stanovnika")}`;
}

/** The one sentence of a type: "Ovdje na jednu apoteku dolazi oko 2.100 stanovnika." */
export function perPlaceText(t: BusinessType, perPlace: number | null, people: number): string {
  const w = wordsOf(t);
  const demand = t.demand ?? "pop";
  if (perPlace === null) return `U krugu od ${kmText(t.reach_m)} nema ${w[4]}, a živi ${peopleText(people, demand)}.`;
  return `Ovdje ${w[3]} dolazi ${peopleText(perPlace, demand)}.`;
}

export function typicalText(t: BusinessType, typical: number | null, municipality: string): string {
  if (typical === null) return `U opštini ${municipality} nijedno naseljeno mjesto nema ${wordsOf(t)[4].replace(/^nijedn\w+ /, "")} u krugu od ${kmText(t.reach_m)}.`;
  return `U opštini ${municipality} je tipično ${peopleText(typical, t.demand ?? "pop")}.`;
}

export function confidenceText(t: BusinessType, level: Confidence, share: number | null, national = false): string {
  const cat = Object.keys(t.competitors)[0];
  if (!t.official) return `Pouzdanost: niska. Za ${wordsOf(t)[2]} ne postoji službeni spisak, pa ne znamo koliko ih OpenStreetMap propušta. Rezultat je demo i ne govori ništa o zaradi.`;
  const pct = share === null ? null : `${Math.round(share * 100)} %`;
  const of = OFFICIAL_LIST[cat] ?? "službenog spiska";
  const where = national ? "u cijeloj Crnoj Gori" : "ovdje";
  const why = national ? " U ovoj opštini je premalo mjesta sa spiska da bismo to izmjerili posebno." : "";
  const scope = t.official === "pharmacy" ? " Spisak pokriva samo državne apoteke (Montefarm), privatne ne provjeravamo." : "";
  if (level === "iskljuceno") return `Rangiranje je isključeno: OpenStreetMap ${where} ima samo oko ${pct} ${of}, pa bi karta pokazala manjak i tamo gdje ga nema.${why}${scope}`;
  if (level === "srednja") return `Pouzdanost: srednja. OpenStreetMap ${where} ima oko ${pct} ${of}; stanovnici po ćeliji su procjena iz popisa 2023.${why}${scope}`;
  return pct
    ? `Pouzdanost: niska. OpenStreetMap ${where} ima samo oko ${pct} ${of}, pa postojećih mjesta vjerovatno ima više nego što vidimo.${why}${scope}`
    : "Pouzdanost: niska. Za ovu opštinu nemamo službeni broj za poređenje.";
}

export function explainPlace(place: Place, typeKey: string, type: BusinessType, municipality: string, rank: number | null, typical: number | null = null): PlaceExplanation {
  const b = place.breakdown;
  const f = b.facts;
  const w = wordsOf(type);
  const lines: PlaceExplanation["lines"] = [];
  const lead = `${perPlaceText(type, place.perPlace, place.people)} ${typicalText(type, typical, municipality)}`;
  lines.push({ text: `${b.demand === "kids" ? "Djeca od 6 do 14 godina" : "Stanovnici"} u krugu od ${kmText(b.reachM)}: ${peopleText(place.people, b.demand)} (procjena, usklađena s popisom 2023)`, label: "procjena" });
  const c = b.competitors;
  const src = c.official ? "OpenStreetMap i službeni spisak" : "OpenStreetMap";
  if (c.count === 0) lines.push({ text: `Postojeće u krugu od ${kmText(c.withinM)}: nema upisanih (${src})`, label: "stvarni podaci" });
  else {
    const names = c.names.length ? `, među njima ${c.names.slice(0, 3).join(", ")}` : "";
    lines.push({ text: `Postojeće: ${numText(c.count, 0)} ${plural(c.count, w[0], w[1], w[2])} u krugu od ${kmText(c.withinM)}, najbliža ${distText(c.nearestM)} (vazdušna udaljenost, ne po putu; ${src})${names}`, label: "stvarni podaci" });
  }
  if (typeKey === "skola") lines.push({ text: `Slobodnog ravnog zemljišta u šestouglu: oko ${numText(f.openHa, 1)} ha (ESA WorldCover)`, label: "stvarni podaci" });
  for (const i of b.info) lines.push({ text: `${INFO_LABEL[i.category] ?? i.category} do ${i.withinM} m: ${numText(i.count, 0)} (OpenStreetMap)`, label: "stvarni podaci", info: true });
  const head = rank ? `mjesto ${letter(rank)}` : "izabrana ćelija";
  return {
    headline: `${type.label}, ${municipality}: ${head}, ${BAND_TEXT[b.band]}`,
    lead,
    lines,
    confidence: confidenceText(type, place.confidence, place.share, place.national),
    cannotSee: [...COMMON_CANNOT_SEE, ...(EXTRA_CANNOT_SEE[typeKey] ?? [])],
  };
}
