// Fixed Bosnian texts for model v2 (FAO classes, limiting factor, mask reasons and labels). Nothing here is AI.
// The content only: popup layout and wording around it follow the approved Pencil screens (task B9b).
import type { Confidence, Criterion, Summary, Zone, ZoneClass } from "../data/suitability";
import { noScoreText, scoreBand, type FactorRow } from "./templates";

/** Band names of the class codes (class.bin.gz 1-4) and zone classes; the same words as scoreBand. */
const BANDS: Record<number, string> = { 1: "vrlo pogodno", 2: "pogodno uz ograničenja", 3: "manje pogodno", 4: "nepogodno" };

/** Band of a class code or zone class; null for no data (0) and masked (255). */
export function classBand(cls: number | ZoneClass): string | null {
  const code = cls === "S1" ? 1 : cls === "S2" ? 2 : cls;
  return BANDS[code as number] ?? null;
}

/** Why a cell has no score: <slug>/mask_reason.bin.gz codes 1-8 (data-prep scripts/35_build_mask_v2.py). */
export const MASK_REASONS: Record<number, string> = {
  1: "javno zelenilo",
  2: "zgrada",
  3: "groblje ili crkva",
  4: "ustanova ili tehnički objekat",
  5: "put ili pruga",
  6: "nacionalni park ili rezervat",
  7: "gradsko građevinsko zemljište",
  8: "satelit: voda, izgrađeno, snijeg ili močvara",
};

/** A label on a cell that keeps its score: <slug>/mask_label.bin.gz codes 1-6. */
export const MASK_LABELS: Record<number, string> = {
  1: "seosko građevinsko zemljište",
  2: "park prirode, spomenik prirode ili predio izuzetnih odlika",
  3: "Emerald područje",
  4: "područje u postupku zaštite",
  5: "manastir",
  6: "zona zaštite izvorišta",
};

/** Said for every cell of a crop the build excluded in this municipality (class N, limiting 0 everywhere). */
export const EXCLUDED_LINE = "isključeno za ovu kulturu";

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Bosnian name of a limiting factor from index.json "criteria", by code (limiting.bin.gz) or id (zone "limiting"). */
export function criterionLabel(criteria: Criterion[] | undefined, key: number | string | null | undefined): string | null {
  if (!criteria || key === null || key === undefined || key === 0) return null;
  const hit = criteria.find((c) => (typeof key === "number" ? c.code === key : c.id === key));
  return hit?.label_bs ?? null;
}

/** "Najviše ograničava: nagib terena." for a zone or a cell; null when nothing limits (no line at all). */
export function limitingLine(criteria: Criterion[] | undefined, key: number | string | null | undefined): string | null {
  const label = criterionLabel(criteria, key);
  return label ? `Najviše ograničava: ${label}.` : null;
}

/** FAO class of one rating 0..100 (scoring.py CLASS_RATING_EDGES 85 / 60 / 40): 1 S1, 2 S2, 3 S3, 4 N. */
export function ratingClass(r: number): 1 | 2 | 3 | 4 {
  return r >= 85 ? 1 : r >= 60 ? 2 : r >= 40 ? 3 : 4;
}

/** Owner rule (2026-12-07): in a vrlo pogodno zone a factor rated 85 or more on average is no real limit, so its
 * "Najviše ograničava" line is hidden. Every other zone, and a factor without a rating mean (forest), keeps the line. */
export function limitShown(zone: Pick<Zone, "class" | "limiting" | "rating_means">): boolean {
  if (!zone.limiting) return false;
  const r = zone.rating_means?.[zone.limiting];
  return !(zone.class === "S1" && typeof r === "number" && r >= 85);
}

/** Why the build excludes a crop in its exclude_municipalities (crops.json), one plain sentence from the research behind
 * the rule: trešnja, docs/research/2026-11-19-new-crops-thresholds.md (high plateaus); mandarina, crops.json kako_znamo
 * and docs/research/2026-12-06-limits-coast.md (Satsuma on Poncirus is damaged below minus 10 degrees). */
const EXCLUDED_WHY: Record<string, string> = {
  tresnja: "Visoke planinske visoravni ove opštine prehladne su za trešnju, pa ovdje nijedno mjesto nije pogodno.",
  mandarina: "Zime ovdje su prehladne za mandarinu, koja strada ispod minus 10 stepeni, pa nijedno mjesto nije pogodno.",
};

export function excludedWhy(cropId: string): string | null {
  return EXCLUDED_WHY[cropId] ?? null;
}

const thousands = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
/** "12.935 ha", "manje od 1 ha" */
const haText = (ha: number) => (ha < 0.5 ? "manje od 1 ha" : `${thousands(Math.round(ha))} ha`);

/** Headline of the result panel from the municipality summary, in words (never the class codes). */
export function classAreaLine(s: Pick<Summary, "s1_area_ha" | "s2_area_ha">): string {
  const s1 = s.s1_area_ha ?? 0;
  const s2 = s.s2_area_ha ?? 0;
  if (s1 > 0) return s2 > 0 ? `Vrlo pogodno je ${haText(s1)} opštine, a još ${haText(s2)} je pogodno uz ograničenja.` : `Vrlo pogodno je ${haText(s1)} opštine.`;
  return `Vrlo pogodnih područja ovdje nema. Pogodno uz ograničenja je ${haText(s2)}.`;
}

/** Last line of "Zašto ova ocjena": the municipality's class areas. */
export function municipalityClassLine(municipality: string, s: Pick<Summary, "s1_area_ha" | "s2_area_ha" | "s3_area_ha">): string {
  return `U opštini ${municipality}: vrlo pogodno ${haText(s.s1_area_ha ?? 0)}, pogodno uz ograničenja ${haText(s.s2_area_ha ?? 0)}, manje pogodno ${haText(s.s3_area_ha ?? 0)}.`;
}

/** Zone confidence of model v2 (zones.py _confidence): zone size, criteria missing for lack of data, shallow stony soil. */
export function confidenceTextV2(level: Confidence): string {
  switch (level) {
    case "visoka":
      return "Pouzdanost: visoka. Područje je veliko, a nijedan podatak za njega ne nedostaje.";
    case "srednja":
      return "Pouzdanost: srednja. Područje je manje, nedostaje mu jedan podatak ili je tlo uglavnom plitko i kamenito.";
    case "niska":
      return "Pouzdanost: niska. Područje je vrlo malo ili mu nedostaje više podataka, pa ga obavezno provjerite na terenu.";
  }
}

export interface CellInput {
  cropLabel: string;
  score: number | null;
  cls: number;
  limiting: number;
  reason: number;
  label: number;
  /** analysis/classes isExcluded for this crop and municipality */
  excluded: boolean;
  /** excludedWhy of the crop, the line under the excluded title */
  why?: string | null;
  /** canyon.bin.gz says 1 */
  canyon?: boolean;
}

export interface CellText {
  /** the heading line */
  title: string;
  /** one line under it, or null */
  text: string | null;
  /** further short lines (limiting factor, label) */
  lines: string[];
  /** the band shown for the cell; null when the cell has no score to show */
  band: string | null;
}

/**
 * Content of the card for a clicked cell outside the listed zones. A masked cell says why and never shows a score;
 * an excluded crop says so; a scored cell takes its band from the class file (worst factor counts) and names its limit.
 */
export function cellText(i: CellInput, criteria: Criterion[] | undefined): CellText {
  const reason = MASK_REASONS[i.reason];
  if (reason) return { title: "Ovdje nema ocjene za sadnju", text: `${capital(reason)}.`, lines: [], band: null };
  if (i.canyon) return { title: "Ovdje nema ocjene za sadnju", text: "Nepristupačan kanjon.", lines: [], band: null };
  if (i.excluded) return { title: `${i.cropLabel}: ${EXCLUDED_LINE}.`, text: i.why ?? null, lines: [], band: null };
  if (i.score === null) {
    const none = noScoreText(false);
    return { title: none.title, text: none.text, lines: [], band: null };
  }
  const band = classBand(i.cls) ?? scoreBand(i.score);
  const label = MASK_LABELS[i.label];
  const lines = [limitingLine(criteria, i.limiting), label ? `${capital(label)}.` : null].filter((x): x is string => x !== null);
  return { title: `${i.cropLabel}: ${band}`, text: null, lines, band };
}

/** Zone rating means (0..100, model v2) as labelled rows; levels on the FAO rating edges (85 S1, 60 S2). */
export function ratingRows(means: Record<string, number | null>, criteria: Criterion[] | undefined): FactorRow[] {
  const rows: FactorRow[] = [];
  for (const [key, r] of Object.entries(means)) {
    if (r === null || r === undefined) continue;
    const label = criterionLabel(criteria, key);
    rows.push({ key, label: label ? capital(label) : key, value: r / 100, level: r >= 85 ? "dobro" : r >= 60 ? "uslovno" : "slabo" });
  }
  return rows;
}
