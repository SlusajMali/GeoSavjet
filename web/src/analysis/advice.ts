// Main-risk choice and work days for the zone popup advice. Maths only, no text.
import type { Zone } from "../data/suitability";
import type { AgroDay } from "../map/api";
import type { FrostNight } from "./agroforecast";
import { FROST_NIGHT_SHARE } from "./agro-params";
import { FROST_C, HEAT_C } from "./frost";

export type RiskKind = "frost" | "chill" | "water" | "soil" | "stone" | "slope" | "elevation" | "aspect" | "forest" | "heat" | "other" | "none" | "unknown";

/** The part of a crops.json profile the advice reads. */
export interface CropConfig {
  region?: string;
  late_frost_cap?: { key: string; min_share: number; max_score: number };
  chill_portions_p10?: { ideal: [number, number] };
  /** model v2 class limits per criterion id (crops.json "criteria") */
  criteria?: Record<string, { ideal?: [number, number] }>;
  [key: string]: unknown;
}

/** Model v2: limiting criterion id of a zone to its advice kind. "other" = named under "Šta ograničava ocjenu" only, no advice text. */
const V2_KIND: Record<string, RiskKind> = {
  frost: "frost",
  chill: "chill", chill_hours: "chill",
  precip: "water", precip_season: "water",
  ph: "soil", rock: "stone", leptosol: "stone",
  slope: "slope", elevation: "elevation", aspect: "aspect",
  forest: "forest",
};

/** Model v2 zone (written with class and limiting), read without the v1 factor means. */
function pickV2(zone: Zone): { kind: RiskKind; value: number | null; id?: string } {
  const id = zone.limiting;
  if (!id) return { kind: zone.class === "S1" ? "none" : "unknown", value: null };
  const kind = V2_KIND[id] ?? "other";
  const value = id === "frost" ? (zone.values?.late_frost_pct ?? null) : id === "chill" ? (zone.values?.chill_cp_p10 ?? null) : null;
  return { kind, value, id };
}

const RAIN_DAY_MM = 2;
const GOOD = 0.8; // privremeno: the "dobro" cut of the factor levels, čeka potvrdu agronoma
/** Zone factor key to risk kind, in tie order. Other factors (cold, warmth, gdd, ndvi) have no advice text. */
const ORDER: [factor: string, kind: RiskKind][] = [
  ["frost", "frost"],
  ["chill", "chill"],
  ["precip", "water"],
  ["humidity", "water"],
  ["soil", "soil"],
  ["slope", "slope"],
  ["elevation", "elevation"],
  ["aspect", "aspect"],
];

/** Key of the crop's late-frost window, capped or not. */
export const frostKeyOf = (crop: CropConfig): string | undefined =>
  crop.late_frost_cap?.key ?? Object.keys(crop).find((k) => k.startsWith("late_frost_") && k !== "late_frost_cap");

export function pickMainRisk(zone: Zone | null, crop: CropConfig): { kind: RiskKind; value: number | null; id?: string } {
  if (!zone) return { kind: "none", value: null };
  if (zone.class !== undefined) return pickV2(zone);
  const cap = crop.late_frost_cap;
  const pct = cap ? zone.values?.[`${cap.key}_pct`] : undefined;
  if (cap && typeof pct === "number" && pct >= cap.min_share * 100) return { kind: "frost", value: pct };
  let best: { kind: RiskKind; value: number } | null = null;
  let known = false;
  for (const [factor, kind] of ORDER) {
    const v = zone.factor_means?.[factor];
    if (typeof v === "number") known = true;
    if (typeof v === "number" && v < GOOD && (!best || v < best.value)) best = { kind, value: v };
  }
  if (!best) return { kind: known ? "none" : "unknown", value: null };
  const key = frostKeyOf(crop);
  if (best.kind === "frost") return { kind: "frost", value: (key ? zone.values?.[`${key}_pct`] : null) ?? null };
  if (best.kind === "chill") return { kind: "chill", value: zone.values?.chill_cp_p10 ?? null };
  return best;
}

/** ISO dates good for work: rain under 2 mm, no frost night, tmax under HEAT_C (project choice, privremeno). */
export function workDays(days: AgroDay[], frostNights: FrostNight[]): string[] {
  const frosty = new Set(frostNights.filter((n) => n.share >= FROST_NIGHT_SHARE.umjereno).map((n) => n.date));
  return days
    .filter((d) => d.rainMm !== null && d.rainMm < RAIN_DAY_MM && d.minC > FROST_C && d.maxC < HEAT_C && !frosty.has(d.date))
    .map((d) => d.date);
}
