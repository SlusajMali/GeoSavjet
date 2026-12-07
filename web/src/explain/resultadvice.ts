// Bosnian wording of the advice panel on the result screen (best-areas mode). Template text, never products or doses.
import { pickMainRisk, type CropConfig, type RiskKind } from "../analysis/advice";
import type { ParcelDay } from "../analysis/parcelday";
import { frostYearsOfTen, weekRisk, weekWater } from "../analysis/resultadvice";
import type { Criterion, Zone } from "../data/suitability";
import { limitingLine, limitShown } from "./classes";
import { frostPct } from "./agroforecast";
import { formatArea, frostDate, scoreBand } from "./templates";
import { dateList } from "./warnings";

const ACC = ["nedjelju", "ponedjeljak", "utorak", "srijedu", "četvrtak", "petak", "subotu"];

/** "u srijedu 2. decembra" */
export function dayPhrase(iso: string): string {
  return `u ${ACC[new Date(`${iso}T12:00:00Z`).getUTCDay()]} ${dateList([iso])}`;
}

/** Headline of the panel. Cut-offs are privremeno, čeka potvrdu agronoma. */
export function panelVerdict(i: { cropLabel: string; sharePct: number | null; bestRank: number; place?: string | null }): string {
  // place: undefined = name still loading (no tail), null = lookup failed (map number), string = nearest place
  const tail = i.place === undefined ? "." : i.place ? `, najbolje u okolini mjesta ${i.place}.` : `, najbolje u okolini mjesta ${i.bestRank} na karti.`;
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
  stone: "Prije sadnje provjerite dubinu tla i kamen na licu mjesta.",
  forest: "Ovdje raste šuma, pa bi prije sadnje trebalo krčenje.",
  other: "Prije sadnje provjerite mjesto na terenu.",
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

const SPOT_VERDICT: Record<string, string> = {
  "vrlo pogodno": "vrlo pogodno za sadnju",
  "pogodno uz ograničenja": "pogodno uz ograničenja",
  "manje pogodno": "manje pogodno, provjerite na terenu",
  nepogodno: "nepogodno za sadnju",
};
const CLASS_BAND: Record<number, string> = { 1: "vrlo pogodno", 2: "pogodno uz ograničenja", 3: "manje pogodno", 4: "nepogodno" };

/** The same two lines for a clicked spot ("Imam svoju parcelu"): what its score says, and what to avoid there.
 * cls = the cell's class code (model v2 class.bin.gz); it wins over the score band, because the worst factor counts. */
export function spotLines(score: number, zone: Zone | null, crop: CropConfig, cls?: number): string[] {
  const n = Math.round(score);
  const band = (cls !== undefined ? CLASS_BAND[cls] : undefined) ?? scoreBand(score);
  return [`Ocjena ove tačke je ${n} od 100, ${SPOT_VERDICT[band]}.`, AVOID[pickMainRisk(zone, crop).kind]];
}

export const FORECAST_DOWN = "Prognoza trenutno nije dostupna.";

/** "Glavni rizik ove sedmice" */
export function riskLine(d: ParcelDay): string {
  const r = weekRisk(d);
  if (r.kind === "frost") return `Mraz (vazduh na 2 m) ${dayPhrase(r.date)}${r.extremeC === null ? "" : `, do ${String(Math.round(r.extremeC)).replace("-", "−")} °C`}.`;
  if (r.kind === "frostNight") return `Hladna noć blizu nule (do +2 °C na 2 m), mraz pri tlu je moguć, ${dayPhrase(r.date)}, oko ${frostPct(r.share)} % varijanti.`;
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

/** Model v2: "Najviše ograničava: <label_bs from index.json>." plus the late-frost history; S1 without a limit says so, S2 without
 * one (or without the labels) says nothing. */
function limitLineV2(zone: Zone, criteria: Criterion[] | undefined): string | null {
  if (!zone.limiting) return zone.class === "S1" ? "Nijedan faktor ovdje ne ograničava ocjenu." : null;
  if (!limitShown(zone)) return null; // owner rule 2026-12-07: rated 85 or more in a vrlo pogodno zone is no real limit
  const line = limitingLine(criteria, zone.limiting);
  if (!line) return null;
  const pct = zone.values?.late_frost_pct;
  if (zone.limiting !== "frost" || typeof pct !== "number") return line;
  const years = Math.round(pct / 10);
  return `${line} ${years < 1 ? "U prošlim godinama rijetko se javljao." : `U prošlim godinama bio je u ${years} od 10 godina.`}`;
}

/** "Šta ograničava ocjenu": one plain history line for late frost, else the limiting factor; null when the zone has no breakdown.
 * criteria = index.json "criteria" (model v2 zones name their limiting factor with it). */
export function limitLine(zone: Zone | null, crop: CropConfig, criteria?: Criterion[]): string | null {
  if (!zone) return null;
  if (zone.class !== undefined) return limitLineV2(zone, criteria);
  const { kind } = pickMainRisk(zone, crop);
  if (kind === "unknown") return null;
  if (kind === "none") return "Nijedan faktor ovdje ne ograničava ocjenu.";
  if (kind === "frost") {
    const f = frostYearsOfTen(zone, crop);
    if (f?.key) return f.years < 1 ? `Kasni mraz poslije ${frostDate(f.key)} ovdje se rijetko javlja.` : `Kasni mraz poslije ${frostDate(f.key)}: u prošlim godinama bio je u ${f.years} od 10 godina.`;
  }
  // the zone data holds factor levels only, not the raw value, so the line names the factor and its time scale, never a direction
  const means = zone.factor_means ?? {};
  const water = (means.humidity ?? 1) < (means.precip ?? 1) ? "vlažnost vazduha u sezoni rasta" : "godišnje padavine";
  return `Ocjenu najviše spušta:${kind === "water" ? ` ${water}` : ` ${LIMIT_NAME[kind]}`}, izvan raspona koji ova kultura traži.`;
}

const LIMIT_NAME: Record<RiskKind, string> = {
  frost: "", chill: "zimsko hlađenje", water: "", soil: "kiselost zemljišta (pH, procjena iz modela)", stone: "", forest: "", other: "",
  slope: "nagib terena", elevation: "nadmorska visina", aspect: "izloženost suncu", heat: "vrućina", none: "", unknown: "",
};

export const CANT_SEE_LINE = "Stanje tla na samoj parceli ne vidimo, pa to provjerite na terenu.";
