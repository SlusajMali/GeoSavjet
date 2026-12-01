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

// ---- Law limits and panel maths (renewable energy law, regagen.co.me, January 2025) ----

/** Pretpostavka: typical panel, about 2 m2 and 0.43 kWp. */
export const PANEL_M2 = 2;
export const PANEL_KWP = 0.43;

/** Art. 66: net metering up to 16 kW (also the simplified connection limit), net billing 16 to 50 kW, commercial scheme above 50 kW. */
export const LAW_KW = { simplified: 16, netBilling: 50 } as const;

const whole = (v: number): number => (Number.isFinite(v) && v > 0 ? Math.floor(v + 1e-9) : 0);

export const panelsFromM2 = (m2: number): number => whole(m2 / PANEL_M2);
export const panelsFromKwp = (kwp: number): number => whole(kwp / PANEL_KWP);
export const kwpFromPanels = (panels: number): number => Math.round(panels * PANEL_KWP * 100) / 100;
export const m2FromPanels = (panels: number): number => panels * PANEL_M2;

export type RoofLimitStatus = "ok" | "over-16" | "over-connection" | "over-roof" | "over-50";

export interface RoofLimitInput {
  kwp: number;
  connectionKw?: number;
  roofM2?: number;
  /** keep calculating above a legal limit; the result is marked `overridden` */
  override?: boolean;
}

export interface RoofLimitResult {
  status: RoofLimitStatus;
  /** largest kWp inside the simplified limits (connection power and 16 kW) */
  maxKwp: number;
  /** largest roof area in m2 for that power, capped by the roof when it is given */
  maxM2: number;
  /** physical: the panels do not fit on the roof the user typed */
  overRoof: boolean;
  /** a legal limit is broken and the user did not override it */
  blocked: boolean;
  overridden: boolean;
}

/** Check a system size against the law (and the roof, which the law does not limit). */
export function roofLimit(i: RoofLimitInput): RoofLimitResult {
  const hasConn = i.connectionKw !== undefined && Number.isFinite(i.connectionKw) && i.connectionKw > 0;
  const maxKwp = Math.min(LAW_KW.simplified, hasConn ? (i.connectionKw as number) : Infinity);
  const maxPanelM2 = m2FromPanels(panelsFromKwp(maxKwp));
  const hasRoof = i.roofM2 !== undefined && Number.isFinite(i.roofM2) && i.roofM2 >= 0;
  const maxM2 = hasRoof ? Math.min(maxPanelM2, i.roofM2 as number) : maxPanelM2;
  const overRoof = hasRoof && m2FromPanels(panelsFromKwp(i.kwp)) > (i.roofM2 as number);

  // Art. 66: above 50 kW only the commercial scheme applies.
  // Art. 62: installed power must not exceed the connection power.
  // Art. 66: above 16 kW net metering ends (net billing 16 to 50 kW).
  let legal: RoofLimitStatus = "ok";
  if (i.kwp > LAW_KW.netBilling) legal = "over-50";
  else if (hasConn && i.kwp > (i.connectionKw as number)) legal = "over-connection";
  else if (i.kwp > LAW_KW.simplified) legal = "over-16";

  const overridden = legal !== "ok" && i.override === true;
  return {
    status: legal !== "ok" ? legal : overRoof ? "over-roof" : "ok",
    maxKwp,
    maxM2,
    overRoof,
    blocked: legal !== "ok" && !overridden,
    overridden,
  };
}

/**
 * Yearly euro value at the user's own tariff; null without a valid tariff.
 * Art. 66: under net metering the surplus carries over as kWh, so value is capped by yearly consumption when given.
 */
export function roofValueEur(i: { yearKwh: number; tariffEurPerKwh: number; yearConsumptionKwh?: number }): number | null {
  const c = i.yearConsumptionKwh;
  const kwh = c !== undefined && Number.isFinite(c) && c >= 0 ? Math.min(i.yearKwh, c) : i.yearKwh;
  return roofSavingsEur(kwh, i.tariffEurPerKwh);
}
