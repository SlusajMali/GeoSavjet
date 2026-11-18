/**
 * Krov: energy of a household roof system from a PVGIS answer per 1 kWp (see site/solarni/api.ts), scaled to the user's power.
 * PVGIS output is linear in peak power, so one cached answer per point, tilt and direction serves every kWp.
 * Money is only the user's own tariff times energy: no tariff is built in because no verified EPCG or REGAGEN price exists (demo).
 */

export interface RoofInput {
  kwp: number;
  /** degrees from horizontal */
  angle: number;
  /** PVGIS convention: 0 south, 90 west, -90 east, 180 north */
  aspect: number;
}

export const ROOF_LIMITS = { kwp: [0.5, 100], angle: [0, 90], aspect: [-180, 180] } as const;

const clamp = (v: number, [lo, hi]: readonly [number, number] | readonly number[], fallback: number): number =>
  Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;

/** Keep user input inside what PVGIS accepts and a roof can have. */
export function clampRoof(i: RoofInput): RoofInput {
  return {
    kwp: clamp(i.kwp, ROOF_LIMITS.kwp, 5),
    angle: Math.round(clamp(i.angle, ROOF_LIMITS.angle, 30)),
    aspect: Math.round(clamp(i.aspect, ROOF_LIMITS.aspect, 0)),
  };
}

export interface RoofEnergy {
  yearKwh: number;
  /** kWh per month, January first */
  monthly: number[];
}

/** Scale a per-kWp PVGIS answer to `kwp` kilowatts. */
export function roofEnergy(perKwp: { yearKwh: number; monthly: number[] }, kwp: number): RoofEnergy {
  return { yearKwh: Math.round(perKwp.yearKwh * kwp), monthly: perKwp.monthly.map((m) => Math.round(m * kwp)) };
}

/** Euro value of the energy at the user's tariff (EUR per kWh); null when the tariff is empty or not a positive number. */
export function roofSavingsEur(yearKwh: number, tariffEurPerKwh: number): number | null {
  return Number.isFinite(tariffEurPerKwh) && tariffEurPerKwh > 0 ? Math.round(yearKwh * tariffEurPerKwh) : null;
}

/** Parse a tariff typed by a person ("0,12" or "0.12"); NaN when it is not a number. */
export function parseTariff(text: string): number {
  return Number(text.trim().replace(",", "."));
}
