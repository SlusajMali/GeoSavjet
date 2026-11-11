// Fixed Bosnian text templates for Poslovna lokacija (Latin script, ijekavica). Nothing here is AI: a later
// Claude + RAG call (GEO Savjetnik) can replace this module behind the same function.
import type { BusinessType, Place, Verdict } from "../analysis/location";
import { distText, kmText, medianText, numText, plural, round10 } from "./location-text";

export type DataLabel = "stvarni podaci" | "procjena";

export interface PlaceExplanation {
  headline: string;
  /** one sentence with the measured number, the unit and the comparison with the Montenegrin median */
  lead: string;
  /** short facts, each with its label; `info` = a count shown as information that does not enter the score */
  lines: Array<{ text: string; label: DataLabel; info?: boolean }>;
  confidence: string;
  cannotSee: string[];
}

const COMPETITOR_PLURAL: Record<string, [string, string, string]> = {
  pharmacy: ["postojeća apoteka", "postojeće apoteke", "postojećih apoteka"],
  cafe: ["postojeći kafić ili bar", "postojeća kafića ili bara", "postojećih kafića i barova"],
  restaurant: ["postojeći restoran", "postojeća restorana", "postojećih restorana"],
  supermarket: ["postojeći market", "postojeća marketa", "postojećih marketa"],
  courier: ["postojeća kurirska služba ili pošta", "postojeće kurirske službe ili pošte", "postojećih kurirskih službi i pošta"],
  post_office: ["postojeća pošta", "postojeće pošte", "postojećih pošta"],
  primary_school: ["postojeća osnovna škola", "postojeće osnovne škole", "postojećih osnovnih škola"],
};

const INFO_LABEL: Record<string, string> = { clinic: "Ambulante, domovi zdravlja i bolnice" };

export const VERDICT_TEXT: Record<Verdict, string> = { iznad: "iznad prosjeka", oko: "oko prosjeka", ispod: "ispod prosjeka" };

const COMMON_CANNOT_SEE = [
  "Cijenu i dostupnost lokala ili zemljišta za zakup ili kupovinu.",
  "Broj prolaznika i saobraćaj, jer nemamo brojanje.",
  "Parking i dozvole opštine.",
  "Sezonske promjene, na primjer turiste ljeti.",
  "Konkurenciju koja nije upisana u OpenStreetMap.",
];

const EXTRA_CANNOT_SEE: Record<string, string[]> = {
  apoteka: ["Uslove za otvaranje apoteke: Crna Gora, koliko smo našli, nema propisanu minimalnu udaljenost između apoteka, ali to provjerite kod Ministarstva zdravlja prije zakupa prostora."],
  skola: ["Planove opštine i Ministarstva prosvjete, vlasništvo zemljišta i put kojim djeca stvarno idu do škole."],
  posta: ["Planove Pošte Crne Gore i ugovorne šaltere u prodavnicama, koji često nisu upisani u OpenStreetMap kao pošta."],
};

const letter = (rank: number) => String.fromCharCode(64 + rank);

function competitorWord(t: BusinessType, n: number): string {
  const cat = Object.keys(t.competitors)[0];
  const w = COMPETITOR_PLURAL[cat] ?? ["postojeće mjesto istog tipa", "postojeća mjesta istog tipa", "postojećih mjesta istog tipa"];
  return plural(n, w[0], w[1], w[2]);
}

function averageWord(t: BusinessType): string {
  return COMPETITOR_PLURAL[Object.keys(t.competitors)[0]]?.[2] ?? "postojećih mjesta istog tipa";
}

export function explainPlace(place: Place, typeKey: string, type: BusinessType, municipality: string, rank: number | null): PlaceExplanation {
  const b = place.breakdown;
  const f = b.facts;
  const verdict = VERDICT_TEXT[b.verdict];
  const avg = b.model === "coverage"
    ? `${averageWord(type)} u Crnoj Gori (medijana oko ${numText(round10(b.benchmark), 0)} djece po školi)`
    : `${averageWord(type)} u Crnoj Gori (medijana oko ${numText(round10(b.benchmark), 0)})`;
  const lines: PlaceExplanation["lines"] = [];
  let lead: string;

  if (b.model === "huff") {
    lead = `Oko ${numText(round10(place.value), 0)} stanovnika iz kruga od ${kmText(b.reachM ?? 1600)} bi ovo mjesto izabralo umjesto postojećih, što je ${verdict} ${avg}, ${medianText(b.ratio)}.`;
    lines.push({ text: `Stanovnici u krugu od ${kmText(b.reachM ?? 1600)}: oko ${numText(round10(b.residents), 0)} (procjena, usklađena s popisom 2023)`, label: "procjena" });
    for (const c of b.components) {
      if (c.scored) continue;
      // the value counts mapped places (offices, schools, hotels...), not people
      lines.push({ text: `${c.label}: ${numText(c.value, 0)} ${plural(c.value, "upisano mjesto", "upisana mjesta", "upisanih mjesta")} u krugu od ${kmText(b.reachM ?? 1600)} (OpenStreetMap)`, label: "stvarni podaci", info: true });
    }
  } else if (b.model === "reach") {
    const m = type.reach_minutes ?? 30;
    const other = m === 30 ? 15 : 30;
    const r = (m === 30 ? f.reach30 : f.reach15) ?? { pop: 0, shop: 0, food: 0 };
    const o = m === 30 ? f.reach15 : f.reach30;
    const n = r.shop + r.food;
    lead = `Za ${m} minuta vožnje stiže se do ${numText(n, 0)} ${plural(n, "adrese", "adrese", "adresa")} za dostavu, ${numText(r.shop, 0)} ${plural(r.shop, "radnje", "radnje", "radnji")} i ${numText(r.food, 0)} ${plural(r.food, "restorana", "restorana", "restorana")}, što je ${verdict} ${avg}.`;
    lines.push({ text: `Radnje i restorani do ${m} min vožnje: ${numText(r.shop, 0)} + ${numText(r.food, 0)} (OpenStreetMap, vrijeme vožnje po putu, bez gužve)`, label: "stvarni podaci" });
    lines.push({ text: `Stanovnici do ${m} min vožnje: oko ${numText(round10(r.pop), 0)} (usklađeni s popisom 2023)`, label: "procjena", info: true });
    if (o) lines.push({ text: `Do ${other} min vožnje: ${numText(o.shop + o.food, 0)} ${plural(o.shop + o.food, "adresa", "adrese", "adresa")} za dostavu, oko ${numText(round10(o.pop), 0)} stanovnika`, label: "procjena", info: true });
    lines.push({ text: `Do magistralnog ili regionalnog puta: ${distText(f.mainM)} po putu`, label: "stvarni podaci" });
    lines.push({ text: `Nagib terena: ${numText(f.slope, 1)}° (Copernicus DEM)`, label: "stvarni podaci" });
  } else {
    lead = `${numText(place.value, 0)} ${plural(place.value, "dijete", "djeteta", "djece")} od 6 do 14 godina živi u krugu od ${kmText(b.reachM ?? 4000)} od ovog mjesta, a do najbliže osnovne škole ima više od ${kmText(b.reachM ?? 4000)} (vazdušna udaljenost, ne po putu). To je ${verdict} ${avg}.`;
    if (f.kidsInCover !== null) lines.push({ text: `Sva djeca od 6 do 14 godina u krugu od ${kmText(b.reachM ?? 4000)}: oko ${numText(round10(f.kidsInCover), 0)} (procjena, usklađena s popisom 2023)`, label: "procjena" });
    lines.push({ text: `Najbliža postojeća osnovna škola: ${distText(f.schoolM)}, vazdušna udaljenost, ne po putu`, label: "stvarni podaci" });
    lines.push({ text: `Slobodnog ravnog zemljišta u šestouglu: oko ${numText(f.openHa, 1)} ha (ESA WorldCover)`, label: "stvarni podaci" });
  }

  if (b.model !== "coverage") {
    const c = b.competitors;
    const within = b.model === "reach" ? "2 km" : kmText(c.withinM);
    if (c.count === 0) lines.push({ text: `Postojeće konkurencije u krugu od ${within}: nema upisanih (OpenStreetMap)`, label: "stvarni podaci" });
    else {
      const names = c.names.length ? `, među njima ${c.names.slice(0, 3).join(", ")}` : "";
      lines.push({ text: `Postojeće: ${numText(c.count, 0)} ${competitorWord(type, c.count)} u krugu od ${within}, najbliža ${distText(c.nearestM)} (vazdušna udaljenost, ne po putu)${names}`, label: "stvarni podaci" });
    }
  }
  for (const i of b.info) lines.push({ text: `${INFO_LABEL[i.category] ?? i.category} do ${i.withinM} m: ${numText(i.count, 0)} (OpenStreetMap)`, label: "stvarni podaci", info: true });

  const confidence =
    place.confidence === "niska"
      ? "Pouzdanost: niska. U ovoj opštini OpenStreetMap ima malo upisanih mjesta, pa postojećih lokala vjerovatno ima više nego što vidimo."
      : "Pouzdanost: srednja. Broj je izračunat iz popisa 2023, satelitskih podataka i OpenStreetMap-a; najslabija karika je to što mapu pišu volonteri.";
  const head = rank ? `mjesto ${letter(rank)}` : "izabrana ćelija";
  return {
    headline: `${type.label}, ${municipality}: ${head}, ${place.score} od 100`,
    lead,
    lines,
    confidence,
    cannotSee: [...COMMON_CANNOT_SEE, ...(EXTRA_CANNOT_SEE[typeKey] ?? [])],
  };
}
