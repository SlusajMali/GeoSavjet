// Fixed Bosnian text templates for Poslovna lokacija (Latin script, ijekavica). Nothing here is AI: a later
// Claude + RAG call (GEO Savjetnik) can replace this module behind the same function.
import type { BusinessType, Place } from "../analysis/location";

const CATEGORY_LABEL: Record<string, string> = {
  cafe: "kafića i barova",
  restaurant: "restorana i brze hrane",
  pharmacy: "apoteka",
  clinic: "ambulanti i bolnica",
  supermarket: "marketa",
  school: "škola i vrtića",
  university: "fakulteta",
  lodging: "smještajnih objekata",
  attraction: "znamenitosti",
  transit: "stajališta i stanica",
  workplace: "kancelarija i ustanova",
  shop_any: "radnji",
  courier: "kurirskih službi i pošta",
};

const COMMON_CANNOT_SEE = [
  "Cijene i dostupnost lokala za zakup ili kupovinu.",
  "Broj prolaznika i saobraćaj: nemamo brojanje.",
  "Parking, pristup i potrebne dozvole.",
  "Sezonske promjene (turisti, studenti).",
  "Konkurenciju koja nije upisana u OpenStreetMap.",
];

const EXTRA_CANNOT_SEE: Record<string, string[]> = {
  apoteka: ["Zakonska ograničenja za otvaranje apoteka: provjerite kod nadležnog ministarstva."],
  skola: ["Broj djece po uzrastu: koristimo ukupan broj stanovnika kao zamjenu."],
  dostavna_baza: ["Stvarne puteve i vrijeme vožnje: udaljenosti su vazdušne, ne po putu."],
};

function withThousands(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

function distance(m: number): string {
  return m >= 1000 ? `${(Math.round(m / 100) / 10).toString().replace(".", ",")} km` : `${m} m`;
}

export interface PlaceExplanation {
  headline: string;
  /** Short facts, each with its label (stvarni podaci / procjena). */
  lines: Array<{ text: string; label: "stvarni podaci" | "procjena" }>;
  confidence: string;
  cannotSee: string[];
}

export function explainPlace(place: Place, typeKey: string, type: BusinessType, municipality: string, rank: number): PlaceExplanation {
  const b = place.breakdown;
  const lines: PlaceExplanation["lines"] = [];
  lines.push({
    text: `U krugu od oko ${distance(type.radius_m)} (vazdušna udaljenost, ne po putu) živi približno ${withThousands(Math.round(b.peopleInCatchment / 10) * 10)} ljudi.`,
    label: "procjena",
  });
  for (const a of b.attractors) {
    const names = a.names.length ? ` (${a.names.join(", ")})` : "";
    lines.push({ text: `Privlači posjetioce: ${a.count} ${CATEGORY_LABEL[a.category] ?? a.category}${names}.`, label: "stvarni podaci" });
  }
  if (b.competitors.count === 0) {
    lines.push({ text: "U krugu nema upisanih konkurenata istog tipa.", label: "stvarni podaci" });
  } else {
    const near = b.competitors.nearestM === null ? "" : b.competitors.nearestM === 0 ? " Najbliži je u istom šestouglu." : ` Najbliži je udaljen oko ${distance(b.competitors.nearestM)} (vazdušna udaljenost, ne po putu).`;
    const names = b.competitors.names.length ? ` Među njima: ${b.competitors.names.join(", ")}.` : "";
    lines.push({ text: `Upisanih konkurenata istog tipa: ${b.competitors.count}.${near}${names}`, label: "stvarni podaci" });
  }
  const confidence =
    place.confidence === "niska"
      ? "Pouzdanost: niska. Karta (OpenStreetMap) u ovoj opštini ima malo upisanih mjesta, pa je konkurencije vjerovatno više nego što vidimo."
      : "Pouzdanost: srednja. Podaci su iz OpenStreetMap-a koji pišu volonteri; ne znamo koliko je nepotpun.";
  return {
    headline: `${type.label}, ${municipality}: mjesto ${rank}, ocjena ${place.score} od 100 (procjena)`,
    lines,
    confidence,
    cannotSee: [...COMMON_CANNOT_SEE, ...(EXTRA_CANNOT_SEE[typeKey] ?? [])],
  };
}
