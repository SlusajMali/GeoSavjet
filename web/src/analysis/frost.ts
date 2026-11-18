// Frost and heat alerts for a parcel from the 7-day Open-Meteo forecast (daily minimum and maximum, about 1 to 11 km cells).
// Rules (provisional, wait for the agronomist): frost when Tmin <= -2 °C, heat when Tmax >= 35 °C.

export const FROST_C = -2;
export const HEAT_C = 35;

/** Months when the crop's buds, flowers or young fruit are hurt by frost (budbreak to fruit set). Privremeno, čeka potvrdu agronoma. */
export const FROST_SENSITIVE_MONTHS: Record<string, number[]> = {
  vinova_loza: [4, 5],
  maslina: [3, 4, 5],
  jabuka: [3, 4, 5],
  sljiva: [3, 4],
  kruska: [3, 4, 5],
  dunja: [4, 5],
  breskva: [2, 3, 4],
};

export interface Day { date: string; minC: number; maxC: number }

export interface WeatherAlert {
  kind: "frost" | "heat";
  /** forecast days (ISO) that break the rule */
  dates: string[];
  /** lowest minimum (frost) or highest maximum (heat) of those days */
  extremeC: number;
  /** frost only: at least one of the days is in the crop's sensitive months */
  sensitive: boolean;
}

/** Pure: the alerts for these forecast days and crop. Empty when nothing crosses a threshold. */
export function parcelAlerts(days: Day[], cropId: string): WeatherAlert[] {
  const out: WeatherAlert[] = [];
  const months = FROST_SENSITIVE_MONTHS[cropId] ?? [];
  const frost = days.filter((d) => d.minC <= FROST_C);
  if (frost.length) {
    out.push({
      kind: "frost",
      dates: frost.map((d) => d.date),
      extremeC: Math.min(...frost.map((d) => d.minC)),
      sensitive: frost.some((d) => months.includes(Number(d.date.slice(5, 7)))),
    });
  }
  const heat = days.filter((d) => d.maxC >= HEAT_C);
  if (heat.length) out.push({ kind: "heat", dates: heat.map((d) => d.date), extremeC: Math.max(...heat.map((d) => d.maxC)), sensitive: true });
  return out;
}
