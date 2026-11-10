// Bosnian copy for the Poslovna lokacija tool page (Latin script, ijekavica). Fixed templates, nothing here is AI.
import type { BusinessType, Model, Place, Rule } from "../analysis/location";
import { explainPlace, type PlaceExplanation } from "./location";
import { kmText, numText, plural, round10 } from "./location-text";

export { medianText, numText, plural } from "./location-text";
export { VERDICT_TEXT } from "./location";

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
};

export const VIEW_LABEL = {
  score: "Ocjena",
  value: "Izmjereni broj",
  people: "Stanovnici",
} as const;
export type ViewKey = keyof typeof VIEW_LABEL;

export const VIEW_NOTE: Record<ViewKey, string> = {
  score: "50 je prosjek postojećih mjesta istog tipa u Crnoj Gori, 100 je dvaput više ili više. Tamni šestouglovi su oni koje pravila isključuju.",
  value: "Broj kupaca, dostupnih kupaca ili djece, zavisno od vrste posla. Tamni šestouglovi su isključeni.",
  people: "Stanovnici po šestouglu: popis 2023 po opštini, raspoređen po zapremini stambenih zgrada (procjena).",
};

/** The measured number in words, with its unit. `minutes` is the scored drive time of the reach model. */
export function valueText(model: Model, v: number, minutes = 30): string {
  if (model === "coverage") return `${numText(Math.round(v), 0)} ${plural(v, "dijete", "djeteta", "djece")} bez škole u blizini`;
  if (model === "reach") {
    const n = Math.round(v);
    return `${numText(n, 0)} ${plural(n, "adresa", "adrese", "adresa")} za dostavu do ${minutes} min vožnje`;
  }
  return `oko ${numText(round10(v), 0)} kupaca`;
}

/** Short unit for compact places (result list, legend). */
export function valueUnit(model: Model, minutes = 30): string {
  if (model === "reach") return `adresa za dostavu do ${minutes} min vožnje`;
  return model === "coverage" ? "djece bez škole u 4 km" : "stanovnika bi izabralo ovo mjesto";
}

/** "Isključeno: ..." with the reason of every failed rule. */
export function excludedText(ids: string[], rules: Record<string, Rule>, pharmacyReason?: string): string {
  const reasons = ids.map((id) => (id === "pharmacy_min_distance" ? pharmacyReason ?? "" : rules[id]?.reason ?? id)).filter(Boolean);
  if (!reasons.length) return "";
  const first = reasons[0].charAt(0).toLowerCase() + reasons[0].slice(1);
  return `Isključeno: ${[first, ...reasons.slice(1)].join(" ")}`;
}

/** Honest outcome when no cell reaches 85 % of the Montenegrin median. */
export function noGoodText(label: string, model: Model, muni: string, best: number | null, benchmark: number, minutes = 30): string {
  // the label stays in the nominative ("Vrsta posla: Apoteka"), so no case ending can go wrong
  if (best === null) return `U opštini ${muni} nijedno mjesto ne prolazi osnovna pravila za ovu vrstu posla (${label}), pa ovdje ne preporučujemo nijednu lokaciju.`;
  return `U opštini ${muni} nijedno mjesto ne dostiže prosjek postojećih u Crnoj Gori (vrsta posla: ${label}): najbolji šestougao ima ${valueText(model, best, minutes)}, a medijana je oko ${numText(round10(benchmark), 0)}. Ovdje ne preporučujemo novu lokaciju, pogledajte susjednu opštinu.`;
}

export const SPOT_COPY_NOTE = "Krug za brojanje mjesta je vazdušna udaljenost, ne po putu.";

export const CANNOT_SEE_GENERAL = [
  "Cijenu i dostupnost lokala ili zemljišta za zakup ili kupovinu.",
  "Broj prolaznika i saobraćaj, jer nemamo brojanje.",
  "Parking i dozvole opštine.",
  "Sezonske promjene, na primjer turiste ljeti.",
  "Konkurenciju koja nije upisana u OpenStreetMap.",
  "Kod kafića, restorana, apoteke, marketa i škole udaljenosti su vazdušne, ne po putu; kod dostavne baze vrijeme vožnje je po putu.",
];

export const SOURCES: Array<{ what: string; source: string; label: "stvarni podaci" | "procjena" | "demo" }> = [
  { what: "Kafići, restorani, apoteke, škole, radnje, kuriri i druga mjesta", source: "OpenStreetMap, Geofabrik, preuzeto 29. oktobra 2026, ODbL", label: "stvarni podaci" },
  { what: "Putevi, pješačke zone, stepenice, stari gradovi, zone namjene", source: "OpenStreetMap, isti izvor", label: "stvarni podaci" },
  { what: "Broj stanovnika po opštini", source: "MONSTAT, Popis 2023, konačni rezultati (saopštenje 133/2024), data.gov.me", label: "stvarni podaci" },
  { what: "Stanovnici i djeca po šestouglu", source: "popis 2023 raspoređen po zapremini stambenih zgrada (GHSL GHS-BUILT-V 2020, EU JRC) i udjelu djece (WorldPop 2020)", label: "procjena" },
  { what: "Granice 25 opština", source: "OpenStreetMap, admin_level 6, ODbL", label: "stvarni podaci" },
  { what: "Voda, šuma, izgrađeno, nagib", source: "ESA WorldCover 2021 (10 m), Copernicus DEM GLO-30", label: "stvarni podaci" },
  { what: "Vrijeme vožnje za dostavnu bazu", source: "naša mreža puteva iz OpenStreetMap-a, brzine iz OSRM profila za automobil, bez gužve", label: "procjena" },
  { what: "Ulična podloga i nazivi mjesta", source: "OpenFreeMap, OpenMapTiles, OpenStreetMap contributors, učitava se pri otvaranju stranice", label: "stvarni podaci" },
  { what: "Pretraga adrese i mjesta", source: "Photon (komoot), OpenStreetMap, poziva se uživo kad kucate", label: "stvarni podaci" },
  { what: "Mjesta oko kliknute tačke", source: "Overpass API, OpenStreetMap uživo, uz pripremljeni fajl kao rezervu", label: "stvarni podaci" },
  { what: "Put i izohrone za prva tri mjesta", source: "Valhalla (FOSSGIS), OpenStreetMap, poziva se uživo kad zatražite", label: "stvarni podaci" },
  { what: "Satelitska podloga", source: "Sentinel-2 cloudless by EOX, CC BY-NC 4.0 (samo nekomercijalna upotreba)", label: "stvarni podaci" },
  { what: "Broj kupaca, ocjena i poređenje s prosjekom", source: "naš račun u pregledniku, metod opisan ispod, izvor svakog parametra je u fajlu business_types.json", label: "procjena" },
];

export const EXPLAIN_BLOCK: Array<{ h: string; p: string }> = [
  {
    h: "Tri koraka",
    p: "Prvo pravila izbace mjesta koja ne mogu da rade: šestougao koji je više od pola more, u kom nema nijedne zgrade, ili, za dostavnu bazu, stari grad, pješačku zonu i strm teren. Onda za svako preostalo mjesto izračunamo jedan broj s jedinicom. Na kraju taj broj poredimo s medijanom postojećih mjesta istog tipa u Crnoj Gori, pa 50 bodova znači tačno taj prosjek, a 100 dvaput više.",
  },
  {
    h: "Kafić, restoran, apoteka, market",
    p: "Koristimo Huffov model iz 1963. godine: svaki blok stanovnika dijeli svoje posjete između svih mjesta u blizini, a bliže mjesto dobija veći dio. Zbir dijelova koje bi novo mjesto osvojilo je broj kupaca. Krug je 1,6 km, vazdušnom linijom, jer toliko ljudi najviše pješače do ovakvih mjesta, a eksponent udaljenosti je 2 za kafić, apoteku i market i 1,5 za restoran, kako preporučuje literatura. U ocjenu ulaze samo stanovnici: zaposlene, učenike i turiste za kafić i restoran samo prebrojimo u krugu i pokažemo, jer za Crnu Goru nema objavljenih težina koje bi ih pomiješale sa stanovnicima.",
  },
  {
    h: "Dostavna baza i škola",
    p: "Za dostavnu bazu brojimo adrese za dostavu, radnje i restorane, do kojih se stiže za 15 minuta vožnje po stvarnoj mreži puteva, a broj za 30 minuta i stanovnike pokažemo samo kao informaciju. Baza mora biti do 300 m po putu od magistralnog ili regionalnog puta. Za školu brojimo djecu od 6 do 14 godina koja žive u krugu od 4 km od mjesta, a danas nemaju osnovnu školu u tom krugu; drugo i treće mjesto ne broje djecu koju prvo već pokriva.",
  },
  {
    h: "Koliko smo sigurni",
    p: "Broj stanovnika po opštini je tačan broj iz popisa 2023. Gdje unutar opštine ti ljudi žive procjenjuje se iz zapremine zgrada sa satelitskih snimaka, pa je broj u jednom krugu procjena, najčešće unutar nekoliko desetina procenata. Metod smo provjerili na postojećim mjestima, a rezultat te provjere piše ispod. Mapu OpenStreetMap pišu volonteri, pa neupisan konkurent znači previše optimističan broj.",
  },
];

/** The template explanation for one cell (rank null = a cell outside the top three). */
export function explainCell(place: Place, typeKey: string, type: BusinessType, municipality: string, rank: number | null): PlaceExplanation {
  return explainPlace(place, typeKey, type, municipality, rank);
}

/** "Kako smo došli do ocjene" text for the chosen type. */
export function methodText(type: BusinessType): string {
  if (type.model === "huff")
    return `Huffov model: stanovnici u krugu od ${kmText(type.reach_m ?? 1600)} (vazdušna udaljenost, ne po putu) dijele posjete između postojećih mjesta i novog, a bliže dobija više, s eksponentom udaljenosti ${numText(type.beta ?? 2, 1)}. U ocjenu ulaze samo stanovnici iz popisa 2023${type.info_components?.length ? ", a zaposlene, učenike, studente i posjetioce u krugu pokazujemo kao običan broj, bez uticaja na ocjenu" : ""}. Broj kupaca se poredi s medijanom postojećih mjesta u Crnoj Gori, pa 50 znači prosjek.`;
  if (type.model === "reach") {
    const m = type.reach_minutes ?? 30;
    return `Broj adresa za dostavu, to jest radnji i restorana upisanih u OpenStreetMap, do kojih se stiže za ${m} minuta vožnje po mreži puteva, bez gužve. Svaka adresa se broji jednom, ništa se ne množi težinama. Stanovnike u tom dosegu i broj za ${m === 30 ? 15 : 30} minuta pokazujemo samo kao informaciju. Baza mora biti do 300 m po putu od magistralnog ili regionalnog puta, na ravnom i izvan pješačkih zona i starih gradova. 50 je medijana postojećih kurirskih službi i pošta.`;
  }
  return `Djeca od 6 do 14 godina u krugu od ${kmText(type.cover_m ?? 4000)} koja danas nemaju osnovnu školu u tom krugu (vazdušna udaljenost, ne po putu). 50 je medijana djece po postojećoj osnovnoj školi u Crnoj Gori.`;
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
  scoreNote: "Ocjena je ocjena šestougla ispod tačke, a brojevi u krugu koriste krug koji ste izabrali.",
  noScore: "Za ovu tačku nema ocjene, jer je izvan opštine koju ste izabrali ili izvan pripremljenih podataka.",
  loading: "Brojim mjesta u krugu...",
  noPoints: "Slojevi mjesta se još učitavaju.",
  basemapDown: "Podloga se nije učitala, naši slojevi rade dalje.",
};

export function beatsText(share: number): string {
  return `Bolje od ${Math.round(share * 100)} % mogućih šestouglova u opštini`;
}

export function gapText(top: string, topScore: number, score: number): string {
  const d = topScore - score;
  if (d <= 0) return `Jednako ili bolje od mjesta ${top} (${topScore})`;
  return `${numText(d, 0)} ${plural(d, "bod", "boda", "bodova")} ispod mjesta ${top} (${topScore})`;
}

/** "najbliže 420 m" for the click card; "nema u krugu" when nothing is near. */
export function nearText(m: number | null): string {
  if (m === null) return "nema u krugu";
  return m >= 1000 ? `najbliže ${numText(m / 1000, 1)} km` : `najbliže ${numText(m, 0)} m`;
}
/** kept for older callers */
export const distText = nearText;
