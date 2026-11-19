// Bosnian copy for the Poslovna lokacija tool page (Latin script, ijekavica). Fixed templates, nothing here is AI.
import type { BusinessType, Place, Rule } from "../analysis/location";
import { explainPlace, presenceWho, wordsOf, type PlaceExplanation } from "./location";
import { kmText, numText, plural } from "./location-text";

export { numText, plural } from "./location-text";
export { BAND_TEXT, confidenceText, perPlaceText, typicalText } from "./location";

export const LAYER_LABEL: Record<string, string> = {
  cafe: "Kafići i barovi",
  restaurant: "Restorani i brza hrana",
  pharmacy: "Apoteke",
  clinic: "Ambulante i bolnice",
  supermarket: "Marketi",
  school: "Škole i vrtići",
  primary_school: "Osnovne škole",
  university: "Fakulteti",
  lodging: "Smještaj",
  attraction: "Znamenitosti",
  transit: "Stajališta i stanice",
  workplace: "Kancelarije i ustanove",
  shop_any: "Radnje",
  courier: "Kuriri i pošte",
  post_office: "Pošte",
};

/** One place, for the popup on a map point. */
export const LAYER_SINGULAR: Record<string, string> = {
  cafe: "Kafić ili bar",
  restaurant: "Restoran ili brza hrana",
  pharmacy: "Apoteka",
  clinic: "Ambulanta ili bolnica",
  supermarket: "Market",
  school: "Škola ili vrtić",
  primary_school: "Osnovna škola",
  university: "Fakultet",
  lodging: "Smještaj",
  attraction: "Znamenitost",
  transit: "Stajalište ili stanica",
  workplace: "Kancelarija ili ustanova",
  shop_any: "Radnja",
  courier: "Kurir ili pošta",
  post_office: "Pošta",
};

export const VIEW_LABEL = {
  score: "Rang u opštini",
  value: "Ljudi po mjestu",
  people: "Stanovnici",
} as const;
export type ViewKey = keyof typeof VIEW_LABEL;

export const VIEW_NOTE: Record<ViewKey, string> = {
  score: "Rang šestougla među naseljenim šestouglovima iste opštine: 90 i više je 10 % najboljih. Tamni šestouglovi su isključeni.",
  value: "Koliko stanovnika (za školu djece) dolazi na jedno postojeće mjesto u dosegu. Tamni šestouglovi su isključeni ili nemaju nijedno mjesto u dosegu.",
  people: "Stanovnici po šestouglu: popis 2023 po opštini, raspoređen po zapremini stambenih zgrada (procjena).",
};

/** Short unit for compact places (result list, legend): "stanovnika na jednu apoteku". */
export function valueUnit(t: BusinessType): string {
  return `${t.demand === "kids" ? "djece" : "stanovnika"} ${wordsOf(t)[3]}`;
}

/** Residents (children) per place with its unit, or "nema nijedne apoteke u dosegu". */
export function valueText(t: BusinessType, perPlace: number | null): string {
  if (perPlace === null) return `nema ${wordsOf(t)[4]} u dosegu`;
  const r = perPlace >= 100 ? Math.round(perPlace / 10) * 10 : Math.round(perPlace);
  return `oko ${numText(r, 0)} ${valueUnit(t)}`;
}

/** Presence types: how many places of the type already stand within reach, "14 kafića i barova u krugu od 800 m". */
export function nearbyText(t: BusinessType, count: number): string {
  const w = wordsOf(t);
  return count === 0 ? `nema ${w[4]} u krugu od ${kmText(t.reach_m)}` : `${numText(count, 0)} ${plural(count, w[0], w[1], w[2])} u krugu od ${kmText(t.reach_m)}`;
}

/** "Isključeno: ..." with the reason of every failed rule. */
export function excludedText(ids: string[], rules: Record<string, Rule>, pharmacyReason?: string): string {
  const reasons = ids.map((id) => (id === "pharmacy_min_distance" ? pharmacyReason ?? "" : rules[id]?.reason ?? id)).filter(Boolean);
  if (!reasons.length) return "";
  const first = reasons[0].charAt(0).toLowerCase() + reasons[0].slice(1);
  return `Isključeno: ${[first, ...reasons.slice(1)].join(" ")}`;
}

/** Honest outcome when nothing can be ranked: every cell fails the rules or has too few people, or OSM is too incomplete here. */
export function noGoodText(label: string, muni: string, gated: string | null): string {
  // the label stays in the nominative ("vrsta posla: Apoteka"), so no case ending can go wrong
  if (gated) return `${gated} Za opštinu ${muni} zato ne pokazujemo najbolja mjesta (vrsta posla: ${label}).`;
  return `U opštini ${muni} nijedno mjesto ne prolazi osnovna pravila ili u dosegu nema dovoljno ljudi (vrsta posla: ${label}), pa ovdje ne pokazujemo nijednu lokaciju.`;
}

export const SPOT_COPY_NOTE = "Krug za brojanje mjesta je vazdušna udaljenost, ne po putu.";

export const CANNOT_SEE_GENERAL = [
  "Cijenu i dostupnost lokala ili zemljišta za zakup ili kupovinu.",
  "Broj prolaznika i saobraćaj, jer nemamo brojanje.",
  "Parking i dozvole opštine.",
  "Sezonske promjene, na primjer turiste ljeti.",
  "Mjesta koja nisu upisana u OpenStreetMap; državne apoteke smo dodali sa spiska Montefarma.",
  "Zaradu: za potrošnju, zakupnine i zatvaranja lokala nema slobodnih podataka, pa za kafić, restoran i market pokazujemo samo koliko mjesto liči na mjesta na kojima takvi lokali već rade.",
  "Udaljenosti su vazdušne, ne po putu, osim mjera ulične mreže za kafić, restoran i market, koje se mjere hodom ulicama.",
];

export const SOURCES: Array<{ what: string; source: string; label: "stvarni podaci" | "procjena" | "demo" }> = [
  { what: "Kafići, restorani, apoteke, pošte, škole, radnje i druga mjesta", source: "OpenStreetMap, Geofabrik, preuzeto 29. oktobra 2026, ODbL", label: "stvarni podaci" },
  { what: "Putevi, pješačke zone, stepenice, stari gradovi, zone namjene", source: "OpenStreetMap, isti izvor", label: "stvarni podaci" },
  { what: "Državne apoteke (55)", source: "Montefarm, data.gov.me, CC BY, ažurirano 9. maja 2025; 22 kojih nema u OpenStreetMap-u dodali smo na kartu", label: "stvarni podaci" },
  { what: "Broj privatnih apoteka po opštini (234)", source: "Ministarstvo zdravlja, Spisak privatnih apoteka u Crnoj Gori, gov.me, objavljeno 21. marta 2015; licenca nije navedena, pa koristimo samo broj po opštini za provjeru potpunosti", label: "stvarni podaci" },
  { what: "Broj poslovnica pošte po opštini (165)", source: "Pošta Crne Gore, postacg.me, pročitano 18. novembra 2026; licenca nije navedena, pa koristimo samo broj po opštini za provjeru potpunosti", label: "stvarni podaci" },
  { what: "Broj osnovnih škola po opštini", source: "Ministarstvo prosvjete, data.gov.me, CC BY, školska 2025/26; bez koordinata, pa samo za provjeru potpunosti", label: "stvarni podaci" },
  { what: "Broj stanovnika po opštini", source: "MONSTAT, Popis 2023, konačni rezultati (saopštenje 133/2024), data.gov.me", label: "stvarni podaci" },
  { what: "Stanovnici i djeca po šestouglu", source: "popis 2023 raspoređen po zapremini stambenih zgrada (GHSL GHS-BUILT-V 2020, EU JRC) i udjelu djece (WorldPop 2020)", label: "procjena" },
  { what: "Granice 25 opština", source: "OpenStreetMap, admin_level 6, ODbL", label: "stvarni podaci" },
  { what: "Voda, šuma, izgrađeno, nagib", source: "ESA WorldCover 2021 (10 m), Copernicus DEM GLO-30", label: "stvarni podaci" },
  { what: "Ulična podloga i nazivi mjesta", source: "OpenFreeMap, OpenMapTiles, OpenStreetMap contributors, učitava se pri otvaranju stranice", label: "stvarni podaci" },
  { what: "Pretraga adrese i mjesta", source: "Photon (komoot), OpenStreetMap, poziva se uživo kad kucate", label: "stvarni podaci" },
  { what: "Mjesta oko kliknute tačke", source: "Overpass API, OpenStreetMap uživo, uz pripremljeni fajl kao rezervu", label: "stvarni podaci" },
  { what: "Put i izohrone za prva tri mjesta", source: "Valhalla (FOSSGIS), OpenStreetMap, poziva se uživo kad zatražite", label: "stvarni podaci" },
  { what: "Satelitska podloga", source: "Sentinel-2 cloudless 2021 by EOX, CC BY-NC-SA 4.0 (samo nekomercijalna upotreba)", label: "stvarni podaci" },
  { what: "Ulična mreža: raskrsnice na 800 m hoda i prolaznost ulica, parkinzi i pijace", source: "OpenStreetMap, isti izvor; naš račun (data-prep/scripts/26_build_location_streets.py)", label: "stvarni podaci" },
  { what: "Ljudi po mjestu i rang u opštini", source: "naš račun u pregledaču (E2SFCA, Luo i Qi 2009, za apoteku, poštu i školu; sličnost s postojećim lokalima, logistička regresija naučena na OpenStreetMap-u, za kafić, restoran i market), izvor svakog parametra je u fajlu business_types.json", label: "procjena" },
];

export const EXPLAIN_BLOCK: Array<{ h: string; p: string }> = [
  {
    h: "Tri koraka",
    p: "Prvo pravila izbace mjesta koja ne mogu da rade: šestougao koji je više od pola more, u kom nema nijedne zgrade, ili, za školu, strm teren bez slobodnog zemljišta, kao i mjesta oko kojih živi premalo ljudi. Onda za apoteku, poštu i školu izračunamo koliko ljudi dolazi na jedno postojeće mjesto iste vrste, a za kafić, restoran i market koliko mjesto liči na mjesta gdje takvi lokali već rade. Na kraju mjesta rangiramo unutar opštine, pa rang 90 znači da je šestougao bolji od 90 % naseljenih šestouglova te opštine.",
  },
  {
    h: "Apoteka, pošta, škola",
    p: "Tražimo kraj kom nedostaje usluga. Metod se zove E2SFCA (Luo i Qi, 2009): svako postojeće mjesto dijeli se na sve ljude oko sebe, bliži se broje više, a onda za svaki kraj saberemo koliko mjesta mu pripada. Doseg je 1,6 km za apoteku i poštu i 4 km za školu, vazdušnom linijom. Uz OpenStreetMap koristimo službeni spisak državnih apoteka (Montefarm), a brojem apoteka (državne i privatne sa spiska iz 2015), pošta i škola u svakoj opštini provjeravamo koliko je mapa tu potpuna.",
  },
  {
    h: "Kafić, restoran, market",
    p: "Za ove poslove nema slobodnih podataka o potrošnji, prolaznicima ni zakupninama, pa ne možemo reći gdje bi se zaradilo. Zato tražimo krajeve koji liče na mjesta na kojima takvi lokali već rade: gusto ucrtane zgrade, ulice kroz koje prolazi mnogo pješačkih puteva, blizina centra i glavne ulice, smještaj za turiste, stajališta, kancelarije, škole, drugi lokali i radnje, parking. Koliko koji od tih činilaca vrijedi naučili smo na postojećim lokalima u drugim opštinama. Konkurencija ne obara rang, jer se kafići i restorani namjerno grupišu, a prazno mjesto pored puta nije dobro samo zato što je prazno. Zato visok rang znači mjesto slično onima gdje ovakvi lokali već rade, a ne priliku, jer ne znamo da li je kraj već zasićen.",
  },
  {
    h: "Koliko smo sigurni",
    p: "Broj stanovnika po opštini je tačan broj iz popisa 2023, a raspored unutar opštine je procjena iz zapremine zgrada. Mapu OpenStreetMap pišu volonteri, pa poredimo koliko službenog spiska ona ima: ispod polovine rangiranje isključujemo. Svaki metod smo provjerili na postojećim mjestima i uporedili s običnim brojanjem stanovnika; vrsta posla koja to brojanje ne pobijedi ostaje demo.",
  },
];

/** The template explanation for one cell (rank null = a cell outside the top three). */
export function explainCell(place: Place, typeKey: string, type: BusinessType, municipality: string, rank: number | null, typical: number | null = null): PlaceExplanation {
  return explainPlace(place, typeKey, type, municipality, rank, typical);
}

/** "Kako smo došli do ranga" text for the chosen type. */
export function methodText(type: BusinessType): string {
  const who = type.demand === "kids" ? "djece od 6 do 14 godina" : "stanovnika";
  if (type.model === "e2sfca")
    return `Koliko ${who} dolazi ${wordsOf(type)[3]} u dosegu od ${kmText(type.reach_m)} (vazdušna udaljenost, ne po putu), po metodu E2SFCA: bliži ljudi i bliža mjesta se broje više. Rang je mjesto šestougla u opštini po tome koliko bi ljudi novo mjesto dijelilo s postojećim; mjesta s manje od ${numText(type.min_demand, 0)} ${type.demand === "kids" ? "djece" : "stanovnika"} u dosegu ne rangiramo.`;
  if (type.model === "presence")
    return `Koliko šestougao liči na mjesta na kojima ${presenceWho(type)} već rade, po ucrtanim zgradama, ulicama, udaljenosti od centra, smještaju za turiste, stajalištima, kancelarijama, školama, drugim lokalima i parkingu (OpenStreetMap). Težine smo naučili na postojećim lokalima u drugim opštinama. Rang je mjesto šestougla u opštini; konkurencija ga ne obara, a o zaradi ne kaže ništa.`;
  return `Koliko stanovnika u krugu od ${kmText(type.reach_m)} dolazi ${wordsOf(type)[3]} (OpenStreetMap). Rang je mjesto šestougla u opštini, a manje gužve znači viši rang. Ovo je demo: ne kaže ništa o zaradi.`;
}

export const competitorsText = (n: number): string => `${numText(n, 0)} ${plural(n, "upisan konkurent", "upisana konkurenta", "upisanih konkurenata")}`;
export const cellsText = (n: number): string => `${numText(n, 0)} ${plural(n, "ćelija", "ćelije", "ćelija")}`;

export function percentText(f: number): string {
  if (f > 0 && f < 0.005) return "manje od 1 %";
  return `${Math.round(f * 100)} %`;
}

/** Texts of the "Izabrano mjesto" panel (click anywhere on the map). */
export const SPOT = {
  empty: "Kliknite bilo gdje na karti i dobićete rezultat šestougla ispod tačke i broj mjesta u krugu oko nje.",
  radiusNote: "Krug za brojanje mjesta je vazdušna udaljenost, ne po putu.",
  scoreNote: "Rang je rang šestougla ispod tačke, a brojevi u krugu koriste krug koji ste izabrali.",
  noScore: "Za ovu tačku nema ranga, jer je izvan opštine koju ste izabrali ili izvan pripremljenih podataka.",
  loading: "Brojim mjesta u krugu...",
  noPoints: "Slojevi mjesta se još učitavaju.",
  basemapDown: "Podloga se nije učitala, naši slojevi rade dalje.",
};

/** "najbliže 420 m" for the click card; "nema u krugu" when nothing is near. */
export function nearText(m: number | null): string {
  if (m === null) return "nema u krugu";
  return m >= 1000 ? `najbliže ${numText(m / 1000, 1)} km` : `najbliže ${numText(m, 0)} m`;
}
/** kept for older callers */
export const distText = nearText;
