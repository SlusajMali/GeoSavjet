// Bosnian lines for the forecast-based parcel numbers. Forecast = procjena.
import { dli, type FrostNight, type GddResult, type HeatDay, type SoilDay } from "../analysis/agroforecast";
import { HEAT_C } from "../analysis/frost";
import type { AgroDay } from "../map/api";

export const FORECAST_LABEL = "model, ne mjerenje na parceli";

const num = (n: number, digits = 0) => n.toFixed(digits).replace(".", ",").replace("-", "−");
// Drop trailing zero decimals ("10" not "10,0").
const free = (n: number, digits = 1) => num(Number(n.toFixed(digits)), Number.isInteger(Number(n.toFixed(digits))) ? 0 : digits);
const DAYS = ["Ned", "Pon", "Uto", "Sri", "Čet", "Pet", "Sub"];
const dm = (iso: string) => `${Number(iso.slice(8, 10))}.${Number(iso.slice(5, 7))}.`;
const dow = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();

export function frostNightLine(n: FrostNight): string | null {
  if (n.share < 0.05) return null;
  const pct = Math.round(n.share * 10) * 10;
  return `${DAYS[dow(n.date)]} ${dm(n.date)} mraz pri tlu oko ${pct} %${n.soilFrost ? ", površina tla ispod 0 °C" : ""}`;
}

export const ensembleNote = (members: number): string =>
  `${members} ${members % 10 === 1 ? "varijanta" : "varijanti"} modela ECMWF, mreža oko 25 km, korigovano na visinu parcele`;

export function gddLine(g: GddResult): string {
  return g.inSeason
    ? `Toplotni dani (baza ${free(g.base)} °C): ${free(g.season)} od 1. aprila, još oko ${free(g.next16)} u narednih 16 dana.`
    : `Prošla sezona (${g.seasonYear}., 1. april do 31. oktobar): ${free(g.season)} toplotnih dana (baza ${free(g.base)} °C).`;
}

export function heatLine(h: HeatDay[]): string | null {
  if (!h.length) return null;
  const max = Math.max(...h.map((d) => d.maxC));
  return `Toplotni stres, ${HEAT_C} °C i više: ${h.map((d) => dm(d.date)).join(", ")}, do ${free(max)} °C.${h.some((d) => d.dryAir) ? " Vrlo suh zrak." : ""}`;
}

export function lightLine(d: AgroDay): string | null {
  if (d.radiationMJ === null || d.sunshineS === null) return null;
  return `Korisna svjetlost oko ${free(dli(d.radiationMJ))} mol/m² dnevno, sunca ${free(d.sunshineS / 3600)} h.`;
}

/** Today = first non-past day; the sum covers the days after it. */
export function et0Line(days: AgroDay[]): string | null {
  const [today, ...rest] = days.filter((d) => !d.past);
  if (!today || today.et0Mm === null) return null;
  const sum = rest.reduce((s, d) => s + (d.et0Mm ?? 0), 0);
  return `Isparavanje (ET0) danas ${free(today.et0Mm)} mm, u narednih 16 dana ukupno ${free(sum)} mm.`;
}

export function soilLine(s: SoilDay): string | null {
  const p = [
    s.t0C !== null && `površina ${num(s.t0C, 1)} °C`,
    s.t6C !== null && `na 6 cm ${num(s.t6C, 1)} °C`,
    s.moisture !== null && `vlaga ${num(s.moisture, 2)} m³/m³`,
  ].filter(Boolean);
  return p.length ? `Tlo: ${p.join(", ")}.` : null;
}
