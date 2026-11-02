// Bosnian copy for the Poslovna lokacija tool page (Latin script, ijekavica). Fixed templates, nothing here is AI.
// Extends explain/location.ts without changing it.
import type { BusinessType, Place } from "../analysis/location";
import { explainPlace, type PlaceExplanation } from "./location";

export const LAYER_LABEL: Record<string, string> = {
  cafe: "Kafići i barovi",
  restaurant: "Restorani i brza hrana",
  pharmacy: "Apoteke",
  clinic: "Ambulante i bolnice",
  supermarket: "Marketi",
  school: "Škole i vrtići",
  university: "Fakulteti",
  lodging: "Smještaj",
  attraction: "Znamenitosti",
  transit: "Stajališta i stanice",
  workplace: "Kancelarije i ustanove",
  shop_any: "Radnje",
  courier: "Kuriri i pošte",
};

/** One place, for the popup on a map point. */
export const LAYER_SINGULAR: Record<string, string> = {
  cafe: "Kafić ili bar",
  restaurant: "Restoran ili brza hrana",
  pharmacy: "Apoteka",
  clinic: "Ambulanta ili bolnica",
  supermarket: "Market",
  school: "Škola ili vrtić",
  university: "Fakultet",
  lodging: "Smještaj",
  attraction: "Znamenitost",
  transit: "Stajalište ili stanica",
  workplace: "Kancelarija ili ustanova",
  shop_any: "Radnja",
  courier: "Kurir ili pošta",
};

export const VIEW_LABEL = {
  score: "Ocjena",
  demand: "Potražnja",
  competition: "Konkurencija",
  people: "Stanovnici",
} as const;
export type ViewKey = keyof typeof VIEW_LABEL;

export const VIEW_NOTE: Record<ViewKey, string> = {
  score: "Ocjena od 0 do 100, relativna unutar opštine: 100 je najbolja ćelija u njoj.",
  demand: "Potražnja od 0 do 100, relativna unutar opštine (ljudi u krugu i mjesta koja ih privlače).",
  competition: "Konkurencija od 0 do 100, relativna unutar opštine (upisana mjesta istog tipa u krugu).",
  people: "Stanovnici po ćeliji, WorldPop 2020 raspoređen po šestouglovima.",
};

export const WEIGHT_NOTE = "privremene težine, čeka potvrdu stručnjaka";

export const CANNOT_SEE_GENERAL = [
  "Cijene i dostupnost lokala za zakup ili kupovinu.",
  "Broj prolaznika i saobraćaj, jer nemamo brojanje.",
  "Parking, pristup i potrebne dozvole.",
  "Sezonske promjene, na primjer turiste i studente.",
  "Konkurenciju koja nije upisana u OpenStreetMap.",
  "Putne udaljenosti, jer su sve udaljenosti vazdušne, ne po putu.",
];

export const SOURCES: Array<{ what: string; source: string; label: "stvarni podaci" | "procjena" | "demo" }> = [
  { what: "Kafići, restorani, apoteke, škole, stajališta, kancelarije i druga mjesta", source: "OpenStreetMap, Geofabrik, preuzeto 29. oktobra 2026, ODbL", label: "stvarni podaci" },
  { what: "Glavni putevi", source: "OpenStreetMap, isti izvor", label: "stvarni podaci" },
  { what: "Broj stanovnika po ćeliji", source: "WorldPop 2020, 100 m, raspoređen po šestouglovima H3", label: "procjena" },
  { what: "Granice 23 opštine", source: "geoBoundaries, ODbL", label: "stvarni podaci" },
  { what: "Ulična podloga i nazivi mjesta", source: "OpenFreeMap, OpenMapTiles, OpenStreetMap contributors, učitava se pri otvaranju stranice", label: "stvarni podaci" },
  { what: "Pretraga adrese i mjesta", source: "Photon (komoot), OpenStreetMap, poziva se uživo kad kucate", label: "stvarni podaci" },
  { what: "Mjesta oko kliknute tačke", source: "Overpass API, OpenStreetMap uživo, uz pripremljeni fajl kao rezervu", label: "stvarni podaci" },
  { what: "Put i izohrone pješice ili automobilom", source: "Valhalla (FOSSGIS), OpenStreetMap, poziva se uživo kad zatražite", label: "stvarni podaci" },
  { what: "Satelitska podloga", source: "Sentinel-2 cloudless by EOX, CC BY-NC 4.0 (samo nekomercijalna upotreba)", label: "stvarni podaci" },
  { what: "Ocjena, potražnja i konkurencija", source: "Naš račun u pregledniku, opisan ispod", label: "procjena" },
  { what: "Težine faktora i poluprečnici", source: "Postavio autor, nisu provjereni", label: "demo" },
];

export const EXPLAIN_BLOCK: Array<{ h: string; p: string }> = [
  {
    h: "Kako se računa",
    p: "Svaka ćelija dobije potražnju, to jest ljude u krugu oko nje plus mjesta koja ih privlače, pa se oduzima konkurencija istog tipa pomnožena jačinom njenog uticaja. Bliže ćelije vrijede više od udaljenih, a najbolja ćelija u opštini dobije 100. Zato se ocjene različitih opština ne mogu međusobno porediti.",
  },
  {
    h: "Koliko smo sigurni",
    p: "Težine su privremene i niko ih nije potvrdio, pa ocjena služi za poređenje mjesta unutar jedne opštine, ne kao procjena zarade. Pouzdanost je niska kad je u opštini upisano manje od 5 mjesta na 1.000 stanovnika, jer je tada konkurencije vjerovatno više nego što vidimo. Viša od srednje nije moguća dok nemamo brojanje prolaznika.",
  },
  {
    h: "Šta ne vidimo",
    p: "Podaci su iz OpenStreetMap-a, koji pišu volonteri, pa nepotpuna karta znači nepotpunu konkurenciju. Ne vidimo ni cijene lokala, ni prolaznike, ni dozvole. Odluku o lokaciji donosi čovjek, a ova karta je samo jedan ulaz u tu odluku.",
  },
];

/** The template explanation, with a headline that also works for a cell that is not in the top three. */
export function explainCell(place: Place, typeKey: string, type: BusinessType, municipality: string, rank: number | null): PlaceExplanation {
  const e = explainPlace(place, typeKey, type, municipality, rank ?? 0);
  if (rank === null) e.headline = `${type.label}, ${municipality}: izabrana ćelija, ocjena ${place.score} od 100 (procjena)`;
  return e;
}

export interface FactorShare {
  label: string;
  /** people-equivalents inside the catchment (no distance fade) */
  value: number;
  /** 0..1 of the demand */
  share: number;
}

/** Rough split of the demand by factor, from the breakdown. It ignores the distance fade used in the score, so it is only a guide. */
export function demandShares(place: Place, type: BusinessType): FactorShare[] {
  const b = place.breakdown;
  const rows: Omit<FactorShare, "share">[] = [{ label: "Stanovnici u krugu", value: b.peopleInCatchment * type.pop }];
  for (const a of b.attractors) rows.push({ label: LAYER_LABEL[a.category] ?? a.category, value: a.count * (type.attractors[a.category] ?? 0) });
  const total = rows.reduce((s, r) => s + r.value, 0);
  return rows.filter((r) => r.value > 0).map((r) => ({ ...r, share: total > 0 ? r.value / total : 0 })).sort((a, b2) => b2.value - a.value);
}

export function percentText(f: number): string {
  if (f > 0 && f < 0.005) return "manje od 1 %";
  return `${Math.round(f * 100)} %`;
}

/** Number with Bosnian decimal comma and dot thousands, at most `dec` decimals. */
export function numText(n: number, dec = 1): string {
  const s = n.toFixed(dec).replace(/\.0+$/, "").replace(/(\.\d*[1-9])0+$/, "$1");
  const [i, d] = s.split(".");
  return i.replace(/\B(?=(\d{3})+(?!\d))/g, ".") + (d ? "," + d : "");
}

/** Bosnian plural by the last digits: 1 one, 2 to 4 few, everything else (and 11 to 14) many. */
export function plural(n: number, one: string, few: string, many: string): string {
  const m100 = n % 100;
  const m10 = n % 10;
  if (m100 >= 11 && m100 <= 14) return many;
  if (m10 === 1) return one;
  if (m10 >= 2 && m10 <= 4) return few;
  return many;
}

export const competitorsText = (n: number): string => `${numText(n, 0)} ${plural(n, "upisan konkurent", "upisana konkurenta", "upisanih konkurenata")}`;
export const cellsText = (n: number): string => `${numText(n, 0)} ${plural(n, "ćelija", "ćelije", "ćelija")}`;

/** Texts of the "Izabrano mjesto" panel (click anywhere on the map). */
export const SPOT = {
  empty: "Kliknite bilo gdje na karti i dobićete broj ljudi, konkurenata, škola, stajališta i puteva u krugu oko te tačke, kao i ocjenu za to mjesto.",
  radiusNote: "Krug je vazdušna udaljenost, ne po putu.",
  scoreNote: "Ocjena računa isti krug kao i mreža (poluprečnik vrste posla), a brojevi ispod koriste krug koji ste izabrali.",
  noScore: "Za ovu tačku nema ocjene, jer je izvan opštine koju ste izabrali ili nema podataka o stanovnicima.",
  loading: "Brojim mjesta u krugu...",
  noPoints: "Slojevi mjesta se još učitavaju.",
  basemapDown: "Podloga se nije učitala, naši slojevi rade dalje.",
};

export function beatsText(share: number): string {
  return `Bolje od ${Math.round(share * 100)} % ćelija u opštini`;
}

export function gapText(top: string, topScore: number, score: number): string {
  const d = topScore - score;
  if (d <= 0) return `Jednako ili bolje od mjesta ${top} (${topScore})`;
  return `${numText(d, 0)} ${plural(d, "bod", "boda", "bodova")} ispod mjesta ${top} (${topScore})`;
}

export function distText(m: number | null): string {
  if (m === null) return "nema u krugu";
  return m >= 1000 ? `najbliže ${numText(m / 1000, 1)} km` : `najbliže ${numText(m, 0)} m`;
}
