// Bosnian wording of the advice panel on the result screen (best-areas mode). Template text, never products or doses.
import { pickMainRisk, type CropConfig, type RiskKind } from "../analysis/advice";
import type { ParcelDay } from "../analysis/parcelday";
import { frostYearsOfTen, weekRisk, weekWater } from "../analysis/resultadvice";
import type { Zone } from "../data/suitability";
import { frostPct } from "./agroforecast";
import { formatArea, frostDate } from "./templates";
import { dateList } from "./warnings";

const ACC = ["nedjelju", "ponedjeljak", "utorak", "srijedu", "četvrtak", "petak", "subotu"];

/** "u srijedu 2. decembra" */
export function dayPhrase(iso: string): string {
  return `u ${ACC[new Date(`${iso}T12:00:00Z`).getUTCDay()]} ${dateList([iso])}`;
}

/** Headline of the panel. Cut-offs are privremeno, čeka potvrdu agronoma. */
export function panelVerdict(i: { cropLabel: string; sharePct: number | null; bestRank: number; place?: string | null }): string {
  // place: undefined = name still loading (no tail), null = lookup failed (map number), string = nearest place
  const tail = i.place === undefined ? "." : `, najbolje oko ${i.place ?? `mjesta ${i.bestRank} na karti`}.`;
  if (i.sharePct === null) return `${i.cropLabel}:${tail.replace(/^,/, "")}`;
  const share = i.sharePct < 1 ? "manje od 1 %" : `${i.sharePct} %`;
  const how = i.sharePct >= 30 ? `dobro uspijeva na ${share} opštine` : `uspijeva na ${i.sharePct >= 10 ? "manjem" : "malom"} dijelu opštine (${share})`;
  return `${i.cropLabel} ovdje ${how}${tail}`;
}

const AVOID: Record<RiskKind, string> = {
  frost: "Izbjegavajte niske kotline i uvale, tamo se kasni mraz zadržava duže.",
  chill: "Zime ovdje daju malo hlađenja, pa sa savjetodavcem provjerite sorte prilagođene blažim zimama.",
  water: "Prije sadnje provjerite kako ćete obezbijediti vodu.",
  soil: "Prije sadnje izmjerite pH tla uzorkom.",
  slope: "Izbjegavajte najstrmije dijelove, a pristup provjerite na licu mjesta.",
  elevation: "Provjerite lokalne uslove na toj nadmorskoj visini prije sadnje.",
  aspect: "Provjerite sunce i vjetar na terenu prije sadnje.",
  heat: "Prije sadnje provjerite mjesto na terenu.",
  none: "Prije sadnje provjerite mjesto na terenu.",
  unknown: "Prije sadnje provjerite mjesto na terenu.",
};

/** Two short lines: where to start (best place) and what to avoid (limiting factor of the best zone). */
export function doLines(i: { bestRank: number; bestAreaM2: number; bestScore: number; zone: Zone | null; crop: CropConfig }): string[] {
  const { kind } = pickMainRisk(i.zone, i.crop);
  return [`Počnite od mjesta ${i.bestRank} na karti (${formatArea(i.bestAreaM2)}), tamo je ocjena najviša: ${Math.round(i.bestScore)} od 100.`, AVOID[kind]];
}

/** The same two lines for a clicked spot ("Imam svoju parcelu"): what its score says, and what to avoid there. */
export function spotLines(score: number, zone: Zone | null, crop: CropConfig): string[] {
  const n = Math.round(score);
  const verdict = n >= 85 ? "vrlo dobar izbor za sadnju" : n >= 70 ? "dobar izbor za sadnju" : "prihvatljiv izbor uz oprez";
  return [`Ocjena ove tačke je ${n} od 100, ${verdict}.`, AVOID[pickMainRisk(zone, crop).kind]];
}

export const FORECAST_DOWN = "Prognoza trenutno nije dostupna.";
/** Licence line of the panel (Open-Meteo is CC BY 4.0); it stays visible even when the forecast is down. */
export const FORECAST_CREDIT = "Prognoza: Open-Meteo.com (CC BY 4.0)";

/** "Glavni rizik ove sedmice" */
export function riskLine(d: ParcelDay): string {
  const r = weekRisk(d);
  if (r.kind === "frost") return `Mraz (vazduh na 2 m) ${dayPhrase(r.date)}${r.extremeC === null ? "" : `, do ${String(Math.round(r.extremeC)).replace("-", "−")} °C`}.`;
  if (r.kind === "frostNight") return `Mraz (vazduh na 2 m) ${dayPhrase(r.date)}, oko ${frostPct(r.share)} %.`;
  if (r.kind === "heat") return `Vrućina ${dayPhrase(r.date)}${r.extremeC === null ? "" : `, do ${Math.round(r.extremeC)} °C`}.`;
  return "Ove sedmice nema izraženog rizika od mraza ni vrućine.";
}

/** "Voda ove sedmice": rain against evaporation, no watering amount. */
export function waterLine(d: ParcelDay): string {
  const w = weekWater(d);
  if (!w) return "Za ovu sedmicu nemamo podatak o kiši i isparavanju.";
  const tail = w.dry ? "suša je moguća" : "zalivanje nije potrebno";
  return `Kiša ${Math.round(w.rainMm)} mm, isparavanje ${Math.round(w.et0Mm)} mm, ${tail}.`;
}

/** "Šta ograničava ocjenu": one plain history line for late frost, else the limiting factor; null when the zone has no breakdown. */
export function limitLine(zone: Zone | null, crop: CropConfig): string | null {
  if (!zone) return null;
  const { kind } = pickMainRisk(zone, crop);
  if (kind === "unknown") return null;
  if (kind === "none") return "Nijedan faktor ovdje ne ograničava ocjenu.";
  if (kind === "frost") {
    const f = frostYearsOfTen(zone, crop);
    if (f) return f.years < 1 ? `Kasni mraz poslije ${frostDate(f.key)} ovdje se rijetko javlja.` : `Kasni mraz poslije ${frostDate(f.key)}: u prošlim godinama bio je u ${f.years} od 10 godina.`;
  }
  // the zone data holds factor levels only, not the raw value, so the line names the factor and its time scale, never a direction
  const water = (zone.factor_means.humidity ?? 1) < (zone.factor_means.precip ?? 1) ? "vlažnost vazduha u sezoni rasta" : "godišnje padavine";
  return `Ocjenu najviše spušta:${kind === "water" ? ` ${water}` : ` ${LIMIT_NAME[kind]}`}, izvan raspona koji ova kultura traži.`;
}

const LIMIT_NAME: Record<RiskKind, string> = {
  frost: "", chill: "zimsko hlađenje", water: "", soil: "kiselost zemljišta (pH, procjena iz modela)",
  slope: "nagib terena", elevation: "nadmorska visina", aspect: "izloženost suncu", heat: "vrućina", none: "", unknown: "",
};

export const CANT_SEE_LINE = "Stanje tla na samoj parceli ne vidimo, pa to provjerite na terenu.";
