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

export type RoofLimitStatus = "ok" | "over-16" | "over-connection" | "over-roof" | "over-50" | "invalid";
/** law: Art. 62 breach; billing: only the scheme changes (Art. 66), not illegal; physical: panels do not fit. */
export type RoofLimitKind = "law" | "billing" | "physical" | null;

export interface RoofLimitInput {
  kwp: number;
  /** omit when unknown; a typed 0 or NaN is invalid */
  connectionKw?: number;
  roofM2?: number;
  /** keep calculating past a law or billing warning; the result is marked `overridden` */
  override?: boolean;
}

export interface RoofLimitResult {
  status: RoofLimitStatus;
  kind: RoofLimitKind;
  /** whole panels actually used; `kwp` is snapped to them and every check and energy figure uses it */
  panels: number;
  kwp: number;
  /** Art. 62 connection power; null when not given */
  maxLegalKwp: number | null;
  maxLegalM2: number | null;
  /** Art. 66 net metering: min(16, connection) */
  maxNetMeteringKwp: number;
  maxNetMeteringM2: number;
  /** from the roof area; null when not given */
  maxRoofKwp: number | null;
  maxRoofM2: number | null;
  /** smallest of the known maxima */
  recommendedKwp: number;
  recommendedM2: number;
  /** physical: the panels do not fit on the roof the user typed */
  overRoof: boolean;
  /** law or billing warning the user may pass; never "illegal" for billing */
  needsConfirm: boolean;
  overridden: boolean;
}

const maxOf = (panels: number) => ({ kwp: kwpFromPanels(panels), m2: m2FromPanels(panels) });

/** Check a system size against the law (and the roof, which the law does not limit). */
export function roofLimit(i: RoofLimitInput): RoofLimitResult {
  const connGiven = i.connectionKw !== undefined;
  const roofGiven = i.roofM2 !== undefined;
  const connOk = connGiven && Number.isFinite(i.connectionKw) && (i.connectionKw as number) > 0;
  const roofOk = roofGiven && Number.isFinite(i.roofM2) && (i.roofM2 as number) > 0;

  const legalP = connOk ? panelsFromKwp(i.connectionKw as number) : null;
  const netP = panelsFromKwp(Math.min(LAW_KW.simplified, connOk ? (i.connectionKw as number) : Infinity));
  const roofP = roofOk ? panelsFromM2(i.roofM2 as number) : null;
  const recP = Math.min(netP, ...(roofP === null ? [] : [roofP]));

  // Snap to whole panels before any check, so 5.5 kWp cannot fail where 5.16 fits.
  const panels = panelsFromKwp(i.kwp);
  const invalid = panels < 1 || (connGiven && !connOk) || (roofGiven && !roofOk);
  const overRoof = !invalid && roofP !== null && panels > roofP;

  // Art. 62: installed power must not exceed the connection power. The only hard legal limit, checked first.
  // Art. 66: above 16 kW net metering ends (net billing 16 to 50 kW), above 50 kW the commercial scheme; legal, only billing changes.
  const kwp = kwpFromPanels(panels);
  let status: RoofLimitStatus = "ok";
  let kind: RoofLimitKind = null;
  if (invalid) status = "invalid";
  else if (connOk && kwp > (i.connectionKw as number)) [status, kind] = ["over-connection", "law"];
  else if (kwp > LAW_KW.netBilling) [status, kind] = ["over-50", "billing"];
  else if (kwp > LAW_KW.simplified) [status, kind] = ["over-16", "billing"];
  else if (overRoof) [status, kind] = ["over-roof", "physical"];

  const warn = kind === "law" || kind === "billing";
  const legal = legalP === null ? null : maxOf(legalP);
  const roof = roofP === null ? null : maxOf(roofP);
  return {
    status,
    kind,
    panels,
    kwp,
    maxLegalKwp: legal && legal.kwp,
    maxLegalM2: legal && legal.m2,
    maxNetMeteringKwp: maxOf(netP).kwp,
    maxNetMeteringM2: maxOf(netP).m2,
    maxRoofKwp: roof && roof.kwp,
    maxRoofM2: roof && roof.m2,
    recommendedKwp: maxOf(recP).kwp,
    recommendedM2: maxOf(recP).m2,
    overRoof,
    needsConfirm: warn && i.override !== true,
    overridden: warn && i.override === true,
  };
}

export interface RoofValue {
  eur: number | null;
  /** kWh produced beyond consumption, never priced; null when it cannot be known */
  surplusKwh: number | null;
  reason: "no-tariff" | "net-billing" | null;
}

/**
 * Yearly euro value at the user's own tariff. Neither case prices surplus.
 * Up to 16 kW (Art. 66 net metering) the surplus carries over as kWh, so only min(production, consumption) is valued
 * and the rest is returned as unpriced surplusKwh.
 * Above 16 kW (net billing, commercial) the self-use share and the surplus price are contractual and unknown: no euro, reason "net-billing".
 */
export function roofValueEur(i: {
  yearKwh: number;
  kwp: number;
  tariffEurPerKwh: number;
  yearConsumptionKwh?: number;
}): RoofValue {
  if (i.kwp > LAW_KW.simplified) return { eur: null, surplusKwh: null, reason: "net-billing" };
  const c = i.yearConsumptionKwh;
  const valued = c !== undefined && Number.isFinite(c) && c >= 0 ? Math.min(i.yearKwh, c) : i.yearKwh;
  const eur = roofSavingsEur(valued, i.tariffEurPerKwh);
  return { eur, surplusKwh: Math.round(i.yearKwh - valued), reason: eur === null ? "no-tariff" : null };
}
