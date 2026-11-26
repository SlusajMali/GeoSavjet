// Bosnian lines for the forecast-based parcel numbers. Forecast = procjena.
import { dli, type FrostNight, type GddResult, type HeatDay, type SoilDay } from "../analysis/agroforecast";
import { HEAT_C } from "../analysis/frost";
import type { AgroDay } from "../map/api";

export const FORECAST_LABEL = "model, ne mjerenje na parceli";

const num = (n: number, digits = 0) => n.toFixed(digits).replace(".", ",").replace("-", "−");
// Drop trailing zero decimals ("10" not "10,0").
const free = (n: number, digits = 1) => num(Number(n.toFixed(digits)), Number.isInteger(Number(n.toFixed(digits))) ? 0 : digits);
const DAYS = ["Nedjelja", "Ponedjeljak", "Utorak", "Srijeda", "Četvrtak", "Petak", "Subota"];
const dm = (iso: string) => `${Number(iso.slice(8, 10))}.${Number(iso.slice(5, 7))}.`;
const dow = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();

/** Frost share in steps of 5 %, rounded down so the number never crosses a tag cut-off (0.49 reads 45, not 50). */
export const frostPct = (share: number) => Math.floor(share * 20 + 1e-9) * 5;

export function frostNightLine(n: FrostNight): string | null {
  if (n.share < 0.05) return null;
  const pct = frostPct(n.share);
  return `${DAYS[dow(n.date)]} ${dm(n.date)} hladna noć blizu nule (do +2 °C na 2 m), mraz pri tlu je moguć, oko ${pct} % varijanti${n.soilFrost ? ", površina tla ispod 0 °C" : ""}`;
}

export function ensembleNote(members: number): string {
  if (members <= 0) return "";
  const t = members % 100;
  const o = members % 10;
  const w = t >= 11 && t <= 14 ? "varijanti" : o === 1 ? "varijanta" : o >= 2 && o <= 4 ? "varijante" : "varijanti";
  return `${members} ${w} modela ECMWF, mreža oko 25 km, korigovano na visinu parcele`;
}

/** null (unknown) gives no line. */
export function gddLine(g: GddResult | null): string | null {
  if (!g) return null;
  return g.inSeason
    ? `Toplotni dani (GDD, baza ${free(g.base)} °C): ${free(g.season)} od 1. aprila, još oko ${free(g.next16)} u narednih 16 dana.`
    : `Prošla sezona (${g.seasonYear}., od 1. aprila do 31. oktobra): ${free(g.season)} toplotnih dana (GDD, baza ${free(g.base)} °C).`;
}

export function heatLine(h: HeatDay[]): string | null {
  if (!h.length) return null;
  const max = Math.max(...h.map((d) => d.maxC));
  return `Toplotni stres, ${HEAT_C} °C i više: ${h.map((d) => dm(d.date)).join(", ")}, do ${free(max)} °C.${h.some((d) => d.dryAir) ? " Vrlo suh vazduh." : ""}`;
}

export function lightLine(d: AgroDay): string | null {
  if (d.radiationMJ === null || d.sunshineS === null) return null;
  return `Korisna svjetlost oko ${free(dli(d.radiationMJ))} mol/m² dnevno, sunca ${free(d.sunshineS / 3600)} h.`;
}

export const span = (k: number) => (k === 1 ? "u narednom danu" : k <= 4 ? `u naredna ${k} dana` : `u narednih ${k} dana`);

/** Today = first non-past day; the sum covers the days after it. */
export function et0Line(days: AgroDay[]): string | null {
  const [today, ...rest] = days.filter((d) => !d.past);
  if (!today || today.et0Mm === null) return null;
  const known = rest.filter((d) => d.et0Mm !== null);
  const head = `Isparavanje (ET0) danas ${free(today.et0Mm)} mm`;
  if (!known.length) return `${head}.`;
  const sum = known.reduce((s, d) => s + (d.et0Mm as number), 0);
  return `${head}, ${span(known.length)} ukupno ${free(sum)} mm.`;
}

export function soilLine(s: SoilDay): string | null {
  const p = [
    s.t0C !== null && `površina ${num(s.t0C, 1)} °C`,
    s.t6C !== null && `na 6 cm ${num(s.t6C, 1)} °C`,
    s.moisture !== null && `vlaga ${num(s.moisture, 2)} m³/m³`,
  ].filter(Boolean);
  return p.length ? `Tlo: ${p.join(", ")}.` : null;
}
