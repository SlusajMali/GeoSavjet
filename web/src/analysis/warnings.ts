// One merged list of frost, heat and disease-risk warnings for a parcel. Risk only, never treatment.
// Thresholds are "privremeno, čeka potvrdu agronoma".
import type { AgroForecast } from "../map/api";
import { DOWNY_310, POWDERY_UCD, SCAB_MILLS } from "./agro-params";
import { appleScab, downyPrimary310, powderyIndex } from "./disease";
import { parcelAlerts } from "./frost";

export type WarningKind = "frost" | "heat" | "plamenjaca" | "pepelnica" | "krastavost";
export type WarningLevel = "nisko" | "umjereno" | "visoko";
export interface ParcelWarning { kind: WarningKind; level: WarningLevel; dates: string[]; source: string; extremeC?: number; index?: number; wetHours?: number; meanC?: number }
export interface WarningSet { warnings: ParcelWarning[]; noRules: boolean; disabled: WarningKind[] }

const KINDS: WarningKind[] = ["frost", "heat", "plamenjaca", "pepelnica", "krastavost"];
const LEVELS: WarningLevel[] = ["visoko", "umjereno", "nisko"];
const SCAB_LEVEL = { slaba: "nisko", umjerena: "umjereno", jaka: "visoko" } as const;
/** Newer crops without disease or other rules; frost and heat still apply to them. */
export const NEWER_7 = new Set(["tresnja", "kajsija", "orah", "lijeska", "smokva", "nar", "mandarina"]);
const FORECAST_WINDOW_DAYS = 7;
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

export function buildWarnings(cropId: string, f: AgroForecast): WarningSet {
  const out: ParcelWarning[] = [];
  const disabled: WarningKind[] = [];

  const ahead = f.days.filter((d) => !d.past).slice(0, FORECAST_WINDOW_DAYS);
  for (const a of parcelAlerts(ahead, cropId)) {
    out.push({ kind: a.kind, level: a.kind === "heat" || a.sensitive ? "visoko" : "umjereno", dates: a.dates, source: "Prognoza Open-Meteo", extremeC: a.extremeC });
  }

  const vine = cropId === "vinova_loza";
  if (vine && DOWNY_310.enabled) {
    const from = addDays(f.today, -FORECAST_WINDOW_DAYS);
    const dates = downyPrimary310(f.hours).filter((d) => d >= from).sort();
    // level stays umjereno: the 3-10 rule is known to over-warn (Rossi et al. 2008)
    if (dates.length) out.push({ kind: "plamenjaca", level: "umjereno", dates, source: "Pravilo 3-10 (FAO 2020)" });
  }
  if (vine && POWDERY_UCD.enabled) {
    const last = powderyIndex(f.hours).at(-1);
    if (last) {
      const b = POWDERY_UCD.bands;
      const level = last.index >= b.visoko[0] ? "visoko" : last.index >= b.umjereno[0] ? "umjereno" : "nisko";
      out.push({ kind: "pepelnica", level, dates: [last.date], source: "UC Davis indeks rizika", index: last.index });
    }
  }
  if (cropId === "jabuka") {
    if (!SCAB_MILLS.enabled) disabled.push("krastavost");
    for (const { event, severity } of appleScab(f.hours)) {
      out.push({ kind: "krastavost", level: SCAB_LEVEL[severity], dates: [event.start.slice(0, 10)], source: "Millsova tablica (MacHardy i Gadoury 1989)", wetHours: event.wetHours, meanC: event.meanC });
    }
  }

  out.sort(
    (a, b) =>
      LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) ||
      (a.dates[0] < b.dates[0] ? -1 : a.dates[0] > b.dates[0] ? 1 : 0) ||
      KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind),
  );
  return { warnings: out, noRules: NEWER_7.has(cropId), disabled };
}
