// Frost and heat alerts for a parcel from the 7-day Open-Meteo forecast (daily minimum and maximum, about 1 to 11 km cells).
// Rules (provisional, wait for the agronomist): frost when Tmin <= -2 °C (olive in winter: -7 °C), heat when Tmax >= 35 °C.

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

/**
 * Winter-hardened limits: in these months the crop is dormant and hardened, so frost only hurts from limitC down.
 * Olive: cold-acclimated leaves and shoots of the less hardy cultivars are damaged from about -7 °C
 * (Barranco et al. 2005, "Frost tolerance of eight olive cultivars", HortScience 40(3): 558-560); young spring
 * growth already from about -2 °C, which FROST_C covers. Privremeno, čeka potvrdu agronoma.
 */
export const WINTER_FROST: Record<string, { months: number[]; limitC: number }> = {
  maslina: { months: [12, 1, 2], limitC: -7 },
};
const winterOf = (cropId: string, date: string) => {
  const w = WINTER_FROST[cropId];
  return w && w.months.includes(Number(date.slice(5, 7))) ? w : undefined;
};
/** The minimum (°C, air at 2 m) at or below which frost is a danger for this crop on this date. */
export const frostLimitC = (cropId: string, date: string) => winterOf(cropId, date)?.limitC ?? FROST_C;
/** True when the date falls in the crop's hardened winter, where the limit is lower than FROST_C. */
export const winterHardened = (cropId: string, date: string) => winterOf(cropId, date) !== undefined;

export interface Day { date: string; minC: number; maxC: number }

export interface WeatherAlert {
  kind: "frost" | "heat";
  /** forecast days (ISO) that break the rule */
  dates: string[];
  /** lowest minimum (frost) or highest maximum (heat) of those days */
  extremeC: number;
  /** frost only: at least one of the days is in the crop's sensitive months or below its winter-hardened limit */
  sensitive: boolean;
}

/** Pure: the alerts for these forecast days and crop. Empty when nothing crosses a threshold. */
export function parcelAlerts(days: Day[], cropId: string): WeatherAlert[] {
  const out: WeatherAlert[] = [];
  const months = FROST_SENSITIVE_MONTHS[cropId] ?? [];
  const frost = days.filter((d) => d.minC <= frostLimitC(cropId, d.date));
  if (frost.length) {
    out.push({
      kind: "frost",
      dates: frost.map((d) => d.date),
      extremeC: Math.min(...frost.map((d) => d.minC)),
      sensitive: frost.some((d) => months.includes(Number(d.date.slice(5, 7))) || winterHardened(cropId, d.date)),
    });
  }
  const heat = days.filter((d) => d.maxC >= HEAT_C);
  if (heat.length) out.push({ kind: "heat", dates: heat.map((d) => d.date), extremeC: Math.max(...heat.map((d) => d.maxC)), sensitive: true });
  return out;
}
