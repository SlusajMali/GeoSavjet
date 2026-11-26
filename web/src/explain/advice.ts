// Bosnian advice for the zone popup: verdict, main risk, what to watch, and the week at this spot. Template text, never products or doses.
import advice from "../../../data-prep/config/advice.json";
import { frostKeyOf, pickMainRisk, workDays, type CropConfig, type RiskKind } from "../analysis/advice";
import { FROST_NIGHT_SHARE } from "../analysis/agro-params";
import type { FrostNight } from "../analysis/agroforecast";
import type { ParcelDay } from "../analysis/parcelday";
import type { Zone } from "../data/suitability";
import { frostPct } from "./agroforecast";
import { cropAfterZa, frostDate, scoreBand } from "./templates";
import { ADVISOR_NOTE, plural } from "./warnings";

const LIMIT: Record<RiskKind, string> = {
  frost: "kasni mraz",
  chill: "zimsko hlađenje",
  water: "voda",
  soil: "kiselost tla",
  slope: "nagib terena",
  elevation: "nadmorska visina",
  aspect: "eksponicija",
  heat: "vrućina",
  none: "",
};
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
    case "frost": {
      const key = frostKeyOf(crop);
      return value === null || !key
        ? "Kasni mraz je ograničenje ovdje. U proljeće pratite prognozu."
        : `Kasni mraz poslije ${frostDate(key)} pogađa ovo mjesto u oko ${Math.round(value)} % godina, a tada je cvijet osjetljiv. U proljeće pratite prognozu.`;
    }
    case "chill": {
      const need = crop.chill_portions_p10?.ideal[0];
      return value === null || need === undefined
        ? "Zimsko hlađenje je ograničenje ovdje."
        : `Zime ovdje daju oko ${Math.round(value)} hladnih jedinica, a ${k} traži bar ${need}.`;
    }
    case "water":
      return NEWER_NO_WATER_ADVICE.has(cropId) ? "Voda je ograničenje ovdje." : "Voda je ograničenje ovdje. Pratite savjet za zalijevanje u Mojoj parceli.";
    case "soil":
      return `Kiselost tla je izvan idealnog raspona za ${za}. Prije sadnje je izmjerite uzorkom.`;
    case "slope":
      return `Teren je strmiji nego što je idealno za ${za}. Provjerite pristup i nagib na licu mjesta.`;
    case "elevation":
      return `Nadmorska visina je izvan idealne za ${za}. Provjerite lokalne uslove prije sadnje.`;
    case "aspect":
      return `Eksponicija nije idealna za ${za}. Provjerite sunce i vjetar na terenu.`;
    default:
      return NO_RISK;
  }
}

/** month 1..12 is optional; without it no planting line is shown. */
export function zoneAdvice(i: { cropLabel: string; cropId: string; score: number; zone: Zone | null; crop: CropConfig; month?: number }): {
  verdict: string;
  riskLine: string | null;
  watchLine: string | null;
} {
  const { kind, value } = pickMainRisk(i.zone, i.crop);
  const head = `${i.cropLabel} ovdje: ${scoreBand(i.score)}.`;
  const verdict = !i.zone ? head : kind === "none" ? `${head} Nema izraženog ograničenja.` : `${head} Najveće ograničenje je ${LIMIT[kind]}.`;
  const riskLine = i.zone ? riskText(kind, value, i.crop, i.cropId, i.cropLabel) : null;
  const key = frostKeyOf(i.crop);
  const planting = i.month ? plantingText(i.cropId, i.crop.region, i.month) : null;
  const watchLine = planting ?? (i.crop.late_frost_cap && key && kind !== "frost" ? `Od ${frostDate(key)} pazite na mraz.` : null);
  return { verdict, riskLine, watchLine };
}

// ---- week at the spot ---------------------------------------------------------------------------

const SHORT = ["Ned", "Pon", "Uto", "Sri", "Čet", "Pet", "Sub"];
const GENITIVE = ["nedjelje", "ponedjeljka", "utorka", "srijede", "četvrtka", "petka", "subote"];
const ACCUSATIVE = ["nedjelju", "ponedjeljak", "utorak", "srijedu", "četvrtak", "petak", "subotu"];
const dow = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const dayWord = (iso: string, today: string) => (iso === today ? "danas" : iso === addDays(today, 1) ? "sutra" : `u ${ACCUSATIVE[dow(iso)]}`);

const nightWhen = (date: string) => `u noći sa ${GENITIVE[dow(addDays(date, -1))]} na ${ACCUSATIVE[dow(date)]}`;
const nightLine = (n: FrostNight) => `Mraz moguć ${nightWhen(n.date)}, oko ${frostPct(n.share)} % varijanti prognoze.`;

function alertLine(d: ParcelDay): string | null {
  const live = d.warnings.warnings.filter((w) => (w.dates.at(-1) as string) >= d.today);
  const first = (w: { dates: string[] }) => w.dates.find((x) => x >= d.today) as string;
  const frost = live.find((w) => w.kind === "frost");
  if (frost) return `Mraz moguć ${nightWhen(first(frost))}.`;
  const heat = live.find((w) => w.kind === "heat");
  if (heat) return `Vrućina moguća ${dayWord(first(heat), d.today)}.`;
  const night = d.frostNights.filter((n) => n.share >= FROST_NIGHT_SHARE.umjereno).reduce<FrostNight | undefined>((a, n) => (!a || n.share > a.share ? n : a), undefined);
  if (night) return nightLine(night);
  if (d.warnings.noRules) return null;
  const pla = live.find((w) => w.kind === "plamenjaca" && w.level !== "nisko");
  if (pla) return `Kiša ${dayWord(first(pla), d.today)} može otvoriti prvu zarazu plamenjačom. ${ADVISOR_NOTE}`;
  const krast = live.find((w) => w.kind === "krastavost" && w.level !== "nisko");
  if (krast) return `Lišće jabuke može ostati vlažno ${dayWord(first(krast), d.today)}, rizik od krastavosti. ${ADVISOR_NOTE}`;
  const pep = live.find((w) => w.kind === "pepelnica" && w.level !== "nisko");
  if (pep) return `Rizik od pepelnice je ${pep.level === "visoko" ? "visok" : "umjeren"}. ${ADVISOR_NOTE}`;
  return null;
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
  const work = dry.length === 0 ? "Nema suhih dana za rad u narednih 7 dana." : `Suhi dani za rad: ${dry.map((x) => SHORT[dow(x)]).join(", ")}.`;
  return [work, alertLine(d) ?? "Bez mraza i vrućine u narednih 7 dana.", irrigationLine(d)].filter((x): x is string => x !== null);
}
