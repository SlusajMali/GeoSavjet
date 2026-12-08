// Bosnian lines for the merged parcel warnings and the irrigation advice. Risk and water only: never products, doses or spray timing.
import type { ParcelWarning, WarningLevel } from "../analysis/warnings";
import type { IrrigationStatus } from "../analysis/waterbalance";
import { span } from "./agroforecast";
import { alertLine } from "./parcel";

export const NO_RULES = "Za ovu kulturu još nemamo pravilo.";
export const DISABLED_LINE = "Krastavost jabuke: pravilo uskoro, čekamo izvornu tablicu.";
export const ADVISOR_NOTE = "O zaštiti odlučite sa savjetodavcem ili agronomom, mi ne preporučujemo sredstva ni doze.";
export const IRRIGATION_LIMITS =
  "Račun pretpostavlja ilovasto tlo, korijen do jednog metra i punu zemlju početkom marta. Ne zna vaše tlo, nagib, travu među redovima ni zalivanja koja niste upisali dugmetom Zalio sam, a prognoza važi za ćeliju od 1 do 11 km. Mnogi vinogradi i maslinjaci se namjerno ne zalijevaju, pa za njih ovo čitajte kao podatak o suši.";

export const MONTHS = ["januara", "februara", "marta", "aprila", "maja", "juna", "jula", "avgusta", "septembra", "oktobra", "novembra", "decembra"];
const join = (a: string[]) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} i ${a[a.length - 1]}`);

/** "14. i 15. maja"; the month is named once per run of dates in the same month. */
export function dateList(dates: string[]): string {
  const parts: string[] = [];
  dates.forEach((d, i) => {
    const m = Number(d.slice(5, 7)) - 1;
    const next = dates[i + 1];
    const monthEnds = !next || Number(next.slice(5, 7)) - 1 !== m;
    parts.push(`${Number(d.slice(8, 10))}.${monthEnds ? ` ${MONTHS[m]}` : ""}`);
  });
  return join(parts);
}

const LEVEL_WORD: Record<WarningLevel, string> = { nisko: "nizak", umjereno: "umjeren", visoko: "visok" };
const SCAB_WORD: Record<WarningLevel, string> = { nisko: "slaboj", umjereno: "umjerenoj", visoko: "jakoj" };
export const plural = (n: number, one: string, few: string, many: string) => {
  const t = n % 100;
  const o = n % 10;
  return o === 1 && t !== 11 ? one : o >= 2 && o <= 4 && (t < 12 || t > 14) ? few : many;
};
const hoursWord = (n: number) => plural(n, "sat", "sata", "sati");

export function warningLine(w: ParcelWarning, cropId: string): string {
  if (w.kind === "frost" || w.kind === "heat") {
    return alertLine({ kind: w.kind, dates: w.dates, extremeC: w.extremeC ?? 0, sensitive: w.level === "visoko" }, cropId);
  }
  if (w.kind === "plamenjaca") {
    const rule = "10 mm kiše ili više pri temperaturi 10 °C ili više. To je rizik po pravilu 3-10, ne nalaz bolesti.";
    return w.forecast
      ? `Procjena: prognoza kiše ${dateList(w.dates)} ispunjava uslove za prvu zarazu plamenjačom, ${rule}`
      : `Procjena: uslovi za prvu zarazu plamenjačom bili su ispunjeni ${dateList(w.dates)}, palo je ${rule}`;
  }
  if (w.kind === "pepelnica") {
    const head = `Procjena: indeks rizika od pepelnice je ${w.index ?? 0} od 100, ${LEVEL_WORD[w.level]}.`;
    return w.level === "visoko" ? `${head} Pri ovakvom vremenu gljiva se može razmnožiti otprilike svakih pet dana.` : head;
  }
  const h = Math.round(w.wetHours ?? 0);
  const t = w.meanC === undefined ? "" : ` pri prosječnih ${Math.round(w.meanC)} °C`;
  const head = w.forecast ? "Procjena, prognoza: lišće bi moglo biti vlažno" : "Procjena: lišće je bilo vlažno";
  return `${head} ${dateList(w.dates)}, ${w.dates.length > 1 ? "najduže " : ""}oko ${h} ${hoursWord(h)}${t}, što po Millsovoj tablici odgovara ${SCAB_WORD[w.level]} zarazi krastavosti.`;
}

export function irrigationLine(s: IrrigationStatus): string {
  const amount = (mm: number) => `oko ${mm} mm, to jest ${mm} ${plural(mm, "litar", "litra", "litara")} po kvadratnom metru`;
  switch (s.kind) {
    case "now": return `Procjena: zalijte sada, ${amount(s.amountMm)}.`;
    case "soon": return `Procjena: zalijte ${s.inDays === 1 ? "sutra" : span(s.inDays)}, ${amount(s.amountMm)}.`;
    case "none": return `Procjena: navodnjavanje nije potrebno ${span(7)}.`;
    case "unknown": return "Procjena: nema dovoljno podataka o kiši i isparavanju za račun navodnjavanja.";
    case "offseason": return "Van sezone navodnjavanja (april do septembar).";
    case "uskoro": return "Savjet za navodnjavanje ove kulture: uskoro.";
  }
}
