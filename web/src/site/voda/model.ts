// Pure helpers of the Voda page: what a lake looked like in one month compared with its OWN history,
// colours, month labels. No DOM here, so it is covered by model.test.ts. All maths comes from analysis/water.ts.
import { MIN_BASELINE, type LakeSeries, type Metric, type Reason, type Standing } from "../../analysis/water";
import type { Reading } from "../../analysis/waterstatus";

export type { Metric, Standing };

export const METRIC_LABEL: Record<Metric, string> = {
  ndci: "Hlorofil (NDCI)",
  red: "Mutnoća (crveni kanal)",
  ext: "Površina vode",
};
export const METRIC_LONG: Record<Metric, string> = {
  ndci: "Pokazatelj hlorofila-a (NDCI)",
  red: "Pokazatelj mutnoće (crveni kanal)",
  ext: "Površina vode",
};

/**
 * Diverging blue to gold (the classic colour-blind-safe pair, lightness also changes along the ramp), usual in between.
 * It marks the deviation from the body's own past, not quality. Orange stays reserved for actions and the selected state.
 */
export const STANDING_COLOUR: Record<Standing, string> = {
  znatno_nize: "#2468C2",
  nize: "#6FA9E6",
  uobicajeno: "#CFE9EC",
  vise: "#E9CF73",
  znatno_vise: "#D69A14",
  nema_poredenja: "#0B1822",
};
export const STANDING_ORDER: Standing[] = ["znatno_nize", "nize", "uobicajeno", "vise", "znatno_vise"];

const WORDS: Record<Metric, Record<Exclude<Standing, "nema_poredenja">, string>> = {
  ext: { znatno_nize: "znatno manja od uobičajene", nize: "manja od uobičajene", uobicajeno: "uobičajena", vise: "veća od uobičajene", znatno_vise: "znatno veća od uobičajene" },
  ndci: { znatno_nize: "znatno niža od uobičajene", nize: "niža od uobičajene", uobicajeno: "uobičajena", vise: "viša od uobičajene", znatno_vise: "znatno viša od uobičajene" },
  red: { znatno_nize: "znatno niža od uobičajene", nize: "niža od uobičajene", uobicajeno: "uobičajena", vise: "viša od uobičajene", znatno_vise: "znatno viša od uobičajene" },
};
/** Short legend words, neutral on purpose. */
export const STANDING_SHORT: Record<Metric, Record<Exclude<Standing, "nema_poredenja">, string>> = {
  ext: { znatno_nize: "znatno manje", nize: "manje", uobicajeno: "uobičajeno", vise: "više", znatno_vise: "znatno više" },
  ndci: { znatno_nize: "znatno niže", nize: "niže", uobicajeno: "uobičajeno", vise: "više", znatno_vise: "znatno više" },
  red: { znatno_nize: "znatno niže", nize: "niže", uobicajeno: "uobičajeno", vise: "više", znatno_vise: "znatno više" },
};

const REASON: Record<Reason, string> = {
  nema_snimaka: "nije bilo upotrebljivog snimka",
  oblaci: "oblaci, magla ili sjenke su prekrili jezero",
  led: "jezero je bilo pod ledom ili snijegom",
  malo_piksela: "ostalo je premalo čistih tačaka na vodi",
};
export const reasonText = (r: Reason | null | undefined) => REASON[r ?? "nema_snimaka"];

const MONTH_NOM = ["januar", "februar", "mart", "april", "maj", "jun", "jul", "avgust", "septembar", "oktobar", "novembar", "decembar"];
const MONTH_SHORT = ["jan", "feb", "mar", "apr", "maj", "jun", "jul", "avg", "sep", "okt", "nov", "dec"];
export const monthLabel = (m: string) => `${MONTH_NOM[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}.`;
const MONTH_LOC = ["januaru", "februaru", "martu", "aprilu", "maju", "junu", "julu", "avgustu", "septembru", "oktobru", "novembru", "decembru"];
/** Locative for "u ..." sentences: "u septembru 2026." (the nominative read "u septembar 2026.") */
export const monthLoc = (m: string) => `${MONTH_LOC[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}.`;
export const monthShort =(m: string) => `${MONTH_SHORT[Number(m.slice(5, 7)) - 1]} ${m.slice(2, 4)}.`;

/** Decimal comma, as in the Bosnian text templates. */
export function fmt(metric: Metric, v: number): string {
  const s = metric === "ext" ? v.toFixed(v < 10 ? 2 : 1) : v.toFixed(3);
  return (metric === "ext" ? s.replace(".", ",") + " km²" : s.replace(".", ","));
}

export type { Reading } from "../../analysis/waterstatus";
export { readingAt } from "../../analysis/waterstatus";

/** The sentence for the chosen month. States the comparison only, never safe or unsafe. */
export function readingSentence(metric: Metric, r: Reading): string {
  if (r.value === null) return `Za ${monthLabel(r.month)} nema vrijednosti: ${reasonText(r.reason)}. Rupu ne popunjavamo.`;
  const v = `${METRIC_LONG[metric]}: ${fmt(metric, r.value)}.`;
  if (r.standing === "nema_poredenja") {
    return `${v} Nema dovoljno istorije za poređenje (za isto doba godine ima ${r.baselineN} ranijih vrijednosti, potrebno je bar ${MIN_BASELINE}).`;
  }
  const subject = metric === "ext" ? "Površina" : "Vrijednost";
  return `${v} ${subject} je ${WORDS[metric][r.standing as Exclude<Standing, "nema_poredenja">]} za ovo doba godine (ranijih vrijednosti: ${r.baselineN}, medijan ${fmt(metric, r.median as number)}).`;
}

/** Every month "YYYY-MM" from the first to the last month any lake has. */
export function monthsOf(all: LakeSeries[]): string[] {
  const set = new Set<string>();
  for (const s of all) for (const r of s.months) set.add(r.m);
  return [...set].sort();
}

/** Plain city text for a count, e.g. "1 jezero", "2 jezera", "5 jezera". */
export function plural(n: number, one: string, few: string, many: string): string {
  const a = n % 10, b = n % 100;
  return `${n} ${a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many}`;
}
