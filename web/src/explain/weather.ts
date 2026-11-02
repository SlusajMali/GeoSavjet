// Bosnian lines for the live weather block ("danas i narednih dana"). Numbers come from Open-Meteo, not from our model.
import type { Outlook } from "../map/api";

const num = (n: number, digits = 0) => n.toFixed(digits).replace(".", ",").replace("-", "\u2212");

export const WEATHER_SOURCE = "VRIJEME · STVARNI PODACI";
export const WEATHER_CREDIT = "Izvor: Open-Meteo (open-meteo.com), prognoza modela, ne mjerenje na parceli.";
export const WEATHER_DOWN = "Vrijeme trenutno nije dostupno, ocjena iznad ne zavisi od njega.";

/** Days with a frost minimum, in correct Bosnian number agreement. */
export function frostPhrase(n: number, total: number): string {
  if (n === 0) return `Mraz (0 °C ili manje) se ne očekuje u narednih ${total} dana.`;
  return `Mraz (0 °C ili manje): ${n} ${n === 1 ? "dan" : "dana"} od narednih ${total}.`;
}

export function outlookLines(o: Outlook): string[] {
  const lines: string[] = [];
  const now: string[] = [];
  if (o.nowC !== null) now.push(`sada ${num(o.nowC)} °C`);
  if (o.soilC !== null) now.push(`tlo ${num(o.soilC, 1)} °C`);
  if (o.soilMoisture !== null) now.push(`vlažnost tla ${num(o.soilMoisture * 100)} %`);
  if (now.length) lines.push(now.join(", ").replace(/^./, (c) => c.toUpperCase()) + ".");
  const min = Math.min(...o.days.map((d) => d.minC));
  const max = Math.max(...o.days.map((d) => d.maxC));
  const rain = o.days.reduce((s, d) => s + d.rainMm, 0);
  lines.push(`Narednih ${o.days.length} dana: najniža ${num(min, 1)} °C, najviša ${num(max, 1)} °C, padavine ${num(rain, rain < 10 ? 1 : 0)} mm.`);
  lines.push(frostPhrase(o.frostDays, o.days.length));
  if (o.elevationM !== null) lines.push(`Nadmorska visina tačke (model): ${o.elevationM} m.`);
  return lines;
}
