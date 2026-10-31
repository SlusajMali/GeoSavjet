// Fixed Bosnian text templates for Solarni potencijal (Latin script, ijekavica). Nothing here is AI: a later
// Claude + RAG call (GEO Savjetnik) can replace this module behind the same function.
import { aspectName, type SolarSite } from "../analysis/solar";

export type SolarLabel = "stvarni podaci" | "procjena";

const COVER_LABEL: Record<SolarSite["dominantCover"], string> = {
  bare: "gola zemlja",
  grass: "travnjak",
  shrub: "šiblje i makija (treba čišćenje)",
  crop: "obradivo zemljište (ima drugu namjenu)",
};

const STRAIGHT = "vazdušna udaljenost, ne po putu";

const CANNOT_SEE = [
  "Zasjenjenje zgradama i drvećem: model vidi samo oblik terena.",
  "Priključak na mrežu i njegov kapacitet: vidimo samo upisane dalekovode i trafostanice, ne i slobodnu snagu.",
  "Vlasništvo nad zemljištem: ovdje ga ne tražimo; provjerite u katastru (Uprava za nekretnine).",
  "Dozvole, prostorne planove i zaštićena područja (nacionalni parkovi, Natura 2000).",
  "Snijeg na panelima, prašinu, poplave i stabilnost tla.",
  "Tačnu parcelu: šestougao ima oko 74 ha, a pogodno zemljište u njemu može biti razbacano.",
];

const LOW_REASON: Record<SolarSite["lowReasons"][number], string> = {
  shade: "teren znatno zasjenjuje mjesto",
  elevation: "velika nadmorska visina (snijeg, teži uslovi gradnje)",
  slope: "teren je strm",
  small: "pogodnog zemljišta je malo",
};

function withThousands(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

function decimal(n: number, digits = 1): string {
  return n.toFixed(digits).replace(".", ",");
}

function distance(m: number): string {
  // the source grid is 100 m, so anything closer than that is "less than 100 m"
  if (m < 100) return "manje od 100 m";
  return m >= 1000 ? `${decimal(Math.round(m / 100) / 10)} km` : `${Math.round(m / 10) * 10} m`;
}

function approx(m: number): string {
  return m < 100 ? distance(m) : `oko ${distance(m)}`;
}

export interface SolarExplanation {
  headline: string;
  /** Short facts, each with its label (stvarni podaci / procjena). */
  lines: Array<{ text: string; label: SolarLabel }>;
  confidence: string;
  cannotSee: string[];
}

export function explainSite(site: SolarSite, municipality: string, rank: number): SolarExplanation {
  const [lo, hi] = site.kwhRange;
  const lines: SolarExplanation["lines"] = [];
  lines.push({
    text: `Očekivana proizvodnja: oko ${withThousands(site.kwhPerKwp)} kWh po instaliranom kWp godišnje (raspon ${withThousands(lo)} do ${withThousands(hi)}). To je oko ${withThousands(site.mwhPerHa)} MWh godišnje po hektaru zemljišta.`,
    label: "procjena",
  });
  lines.push({
    text: `Pogodnog zemljišta u šestouglu: oko ${Math.round(site.eligibleHa)} ha, uglavnom ${COVER_LABEL[site.dominantCover]}.`,
    label: "stvarni podaci",
  });
  lines.push({
    text: `Nagib terena: oko ${decimal(site.slopeDeg)}°, okrenut prema pravcu: ${aspectName(site.aspectDeg)}. Teren zasjenjuje oko ${decimal(site.shadeLossPct)} % godišnjeg zračenja.`,
    label: "stvarni podaci",
  });
  lines.push({
    text: `Najbliži put: ${approx(site.roadM)} (${STRAIGHT}).`,
    label: "stvarni podaci",
  });
  lines.push({
    text: `Najbliži upisani dalekovod ili trafostanica: ${approx(site.gridM)} (${STRAIGHT}).`,
    label: "stvarni podaci",
  });
  const where = site.settlementName ? ` (${site.settlementName})` : "";
  lines.push({
    text: `Najbliže naselje${where}: ${approx(site.settlementM)} (${STRAIGHT}).`,
    label: "stvarni podaci",
  });
  const confidence =
    site.confidence === "niska"
      ? `Pouzdanost: niska. ${capitalize(site.lowReasons.map((r) => LOW_REASON[r]).join("; "))}. Procjena je grubo orijentaciona.`
      : "Pouzdanost: srednja. Model je provjeren prema PVGIS-u na deset poznatih mjesta, ali nemamo stvarna mjerenja na ovom mjestu.";
  return {
    headline: `Solarna elektrana, ${municipality}: mjesto ${rank}, ocjena ${site.score} od 100 (procjena)`,
    lines,
    confidence,
    cannotSee: CANNOT_SEE,
  };
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Minimal shape of the "validation_summary" block of web/public/data/solar/validation.json. */
export interface SolarValidationSummary {
  n: number;
  mae_kwh_pct: number;
  max_abs_err_kwh_pct: number;
  mean_err_kwh_pct: number;
}

/** One honest sentence on how far the yield estimate was from PVGIS at the named places. */
export function explainModelAccuracy(v: SolarValidationSummary): string {
  const bias = v.mean_err_kwh_pct >= 0 ? "u prosjeku više" : "u prosjeku manje";
  return (
    `Provjera (procjena prema PVGIS-u, evropskom izvoru zasnovanom na satelitskim snimcima, ne na mjerenjima na terenu): ` +
    `na ${v.n} poznatih mjesta naša procjena se razlikuje oko ${decimal(v.mae_kwh_pct)} %, najviše ${decimal(v.max_abs_err_kwh_pct)} %, ` +
    `${bias} za ${decimal(Math.abs(v.mean_err_kwh_pct))} %. Na sjeveru je procjena obično nešto optimističnija.`
  );
}

/** Rooftop view: one sentence for the yield at a spot. */
export function explainRoofYield(kwhPerKwp: number, uncertaintyPct: number): string {
  const lo = Math.round(kwhPerKwp * (1 - uncertaintyPct / 100));
  const hi = Math.round(kwhPerKwp * (1 + uncertaintyPct / 100));
  return (
    `Na ovom mjestu panel nagnut 30° prema jugu daje oko ${withThousands(kwhPerKwp)} kWh po kWp godišnje (procjena, raspon ${withThousands(lo)} do ${withThousands(hi)}). ` +
    `Model ne vidi zgrade i drveće koji bacaju hlad, pa je za konkretan krov potreban pregled na licu mjesta.`
  );
}
