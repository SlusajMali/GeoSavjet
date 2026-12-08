// Bosnian advice for the zone popup: verdict, main risk, what to watch, and the week at this spot. Template text, never products or doses.
import advice from "../../../data-prep/config/advice.json";
import { pickMainRisk, workDays, type CropConfig, type RiskKind } from "../analysis/advice";
import type { ParcelDay } from "../analysis/parcelday";
import type { Zone } from "../data/suitability";
import { todayItems } from "./parcelday";
import { cropAfterZa, scoreBand } from "./templates";
import { ADVISOR_NOTE, MONTHS, plural } from "./warnings";

const NEWER_NO_WATER_ADVICE = new Set(["tresnja", "kajsija", "orah", "lijeska", "smokva", "nar", "mandarina"]);

export const NO_RISK = "Nema izraženog rizika za ovu kulturu ovdje.";

interface PlantingItem { cropId: string; kind: string; region: string; monthFrom: number; monthTo: number; text: string }

/** Planting item of advice.json for this crop, month and region (north = continental, south = south, all matches only "all"). */
function plantingText(cropId: string, region: string | undefined, month: number): string | null {
  const want = region === "south" ? "south" : region === "north" ? "continental" : "all";
  const hit = (advice.items as PlantingItem[]).find(
    (i) => i.kind === "planting" && i.cropId === cropId && (i.region === "all" || i.region === want) && month >= i.monthFrom && month <= i.monthTo,
  );
  return hit?.text ?? null;
}

function riskText(kind: RiskKind, value: number | null, crop: CropConfig, cropId: string, cropLabel: string): string {
  const k = cropLabel.toLowerCase();
  const za = cropAfterZa(cropId);
  switch (kind) {
    case "frost":
      // the crop's own bloom window, which moves with elevation, so no fixed date is named
      return value === null
        ? "Kasni mraz je ograničenje ovdje. U proljeće pratite prognozu."
        : `Kasni mraz u vrijeme cvjetanja pogađa ovo mjesto u oko ${Math.round(value)} % godina, a tada je cvijet osjetljiv. U proljeće pratite prognozu.`;
    case "chill": {
      const need = crop.criteria?.chill?.ideal?.[0];
      return value === null || need === undefined
        ? ""
        : `Zime ovdje daju oko ${Math.round(value)} hladnih jedinica, a ${k} traži bar ${need}.`;
    }
    case "water":
      return NEWER_NO_WATER_ADVICE.has(cropId) ? "" : "Pratite savjet za zalijevanje u Mojoj parceli."; // the limit itself is named under "Šta ograničava ocjenu"
    case "soil":
      return `pH tla je izvan idealnog raspona za ${za}. Prije sadnje ga izmjerite uzorkom.`;
    case "stone":
      return "Zemljište je ovdje plitko ili kamenito. Prije sadnje provjerite dubinu tla na licu mjesta.";
    case "forest":
      return "Ovdje raste šuma, pa bi prije sadnje trebalo krčenje.";
    case "other":
      return ""; // named under "Šta ograničava ocjenu" (explain/resultadvice limitLine), no advice of its own
    case "slope":
      return `Teren je strmiji nego što je idealno za ${za}. Provjerite pristup i nagib na licu mjesta.`;
    case "elevation":
      return `Nadmorska visina je izvan idealne za ${za}. Provjerite lokalne uslove prije sadnje.`;
    case "aspect":
      return `Okrenutost prema suncu nije idealna za ${za}. Provjerite sunce i vjetar na terenu.`;
    default:
      return NO_RISK;
  }
}

/** month 1..12 is optional; without it no planting or frost-watch line is shown. */
export function zoneAdvice(i: { cropLabel: string; cropId: string; score: number; zone: Zone | null; crop: CropConfig; month?: number }): {
  verdict: string;
  riskLine: string | null;
  watchLine: string | null;
} {
  const { kind, value } = pickMainRisk(i.zone);
  const head = `${i.cropLabel} ovdje: ${scoreBand(i.score)}.`;
  const known = i.zone !== null && kind !== "unknown";
  const verdict = head; // the limiting factor is named under "Šta ograničava ocjenu" (explain/resultadvice limitLine)
  const riskLine = (known ? riskText(kind, value, i.crop, i.cropId, i.cropLabel) : "") || null;
  const planting = i.month ? plantingText(i.cropId, i.crop.region, i.month) : null;
  // shortcut: bloom start at the crop's ref_elev_m, not shifted for this zone's elevation; shift it if owners report late dates
  const start = i.crop.frost?.start;
  const frostWatch = i.month && start && kind !== "frost" && i.month < start[0] ? `Od ${start[1]}. ${MONTHS[start[0] - 1]} pazite na mraz.` : null;
  return { verdict, riskLine, watchLine: planting ?? frostWatch };
}

// ---- week at the spot ---------------------------------------------------------------------------

const DAY_NAMES = ["nedjelja", "ponedjeljak", "utorak", "srijeda", "četvrtak", "petak", "subota"];
const dow = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();
const DISEASE = new Set<string>(["plamenjaca", "pepelnica", "krastavost"]);

/** Same wording as the "Danas" card (todayItems), one line: frost or heat alert, ensemble frost night, disease risk, else calm (only when the ensemble ran). */
function warnLine(d: ParcelDay): string | null {
  const items = todayItems(d);
  const alert = items.find((x) => x.kind === "frost" || x.kind === "heat");
  if (alert) return alert.body;
  const calm = items.find((x) => x.kind === "frostheat");
  if (calm && calm.tag !== "NEMA") return calm.body;
  const disease = items.find((x) => DISEASE.has(x.kind));
  if (disease) return `${disease.body} ${ADVISOR_NOTE}`;
  return calm && d.ensembleMembers > 0 ? calm.body : null;
}

function irrigationLine(d: ParcelDay): string | null {
  if (d.warnings.noRules) return null;
  const s = d.irrigation;
  if (s.kind === "now") return `Zalijte danas, oko ${s.amountMm} mm.`;
  if (s.kind === "soon") return `Zalijte ${s.inDays === 1 ? "sutra" : `za ${s.inDays} ${plural(s.inDays, "dan", "dana", "dana")}`}, oko ${s.amountMm} mm.`;
  if (s.kind === "none") return "Zalijevanje nije potrebno ove sedmice.";
  return null;
}

/** At most 3 lines: work days, the first warning that matters, water. Forecast wording is "moguć", never certain. */
export function weekAdvice(d: ParcelDay): string[] {
  const dry = workDays(d.days7, d.frostNights);
  const work = dry.length === 0 ? "Nema suhih dana za rad u narednih 7 dana." : `Suhi dani za rad: ${dry.map((x) => DAY_NAMES[dow(x)]).join(", ")}.`;
  return [work, warnLine(d), irrigationLine(d)].filter((x): x is string => x !== null);
}
