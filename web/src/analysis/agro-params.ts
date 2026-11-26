// Rule constants for forecast, disease and irrigation warnings in "Moja parcela".
// Thresholds are "privremeno, čeka potvrdu agronoma". Every sourced value below was read from the original or a
// named extension page on 2026-11-22. Where the spec differed from the source, the source wins (marked DIFF).
//
// FAO-56 = Allen R.G. et al. 1998, FAO Irrigation and Drainage Paper 56, https://www.fao.org/4/x0490e/x0490e00.htm
//  - Table 11 (ch. 6, x0490e0b.htm), "Lengths of crop development stages", days Init/Dev/Mid/Late + planting month:
//      "Grapes ... 30 60 40 80 210 April Mid Latitudes (wine)"
//      "Olives 30 90 60 90 270 March Mediterranean"  (the "270" is printed with footnote 5 as "2705")
//      "Deciduous Orchard 20 70 90 30 210 March High Latitudes", "20 70 120 60 270 March Low Latitudes"
//    The table gives only a month; day 1 of that month is used here.
//  - Table 12 (ch. 6, x0490e0b.htm) Kc ini / mid / end:
//      "Apples, Cherries, Pears - no ground cover, killing frost 0.45 0.95 0.70"
//      "Apricots, Peaches, Stone Fruit - no ground cover, killing frost 0.45 0.90 0.65"
//      "Grapes - Wine 0.30 0.70 0.45", "Olives (40 to 60% ground coverage by canopy) 0.65 0.70 0.70"
//    Table 12 has no quince row: dunja uses the apple/pear row (assumption). Plums are in footnote 20 "stone fruit".
//  - Table 22 (ch. 8, x0490e0e.htm) Zr [m] and p: "Grapes - Wine 1.0-2.0 0.45", "Apples, Cherries, Pears 1.0-2.0 0.50",
//    "Apricots, Peaches, Stone Fruit 1.0-2.0 0.50", "Olives (40 to 60% ground coverage by canopy) 1.2-1.7 0.65".
//    Zr = 1.0 m is the low end of grapes and pome/stone fruit (Table 22); for olives the low end is 1.2, 1.0 is kept
//    so all crops share one RAW basis (DIFF, conservative: smaller TAW).
//  - Table 19 (ch. 7, x0490e0c.htm) "Loam: thetaFC 0.20-0.30, thetaWP 0.07-0.17, (FC-WP) 0.13 - 0.18 m3/m3".
//    0.14 is inside that range, near the low end (project choice).
//  - Eq. 82 TAW = 1000 (thetaFC - thetaWP) Zr, eq. 83 RAW = p TAW (ch. 8).
//  - Ch. 8, water balance text: "Daily precipitation in amounts less than about 0.2 ETo is normally entirely
//    evaporated and can usually be ignored in the water balance calculations".
// UC IPM, "Grape: Powdery Mildew" (Gubler, UC Davis; page text updated 12/14), https://ipm.ucanr.edu/agriculture/grape/powdery-mildew/
//  section "Risk Index (RI)": epidemic starts "when there are 3 consecutive days with 6 or more continuous hours of
//  temperatures between 70 and 85 F"; start phase "add 20 points for each day"; "if a day has fewer than 6 continuous
//  hours ... reset the index to 0"; "If the index reaches 60, an epidemic is under way"; after that +20 / -10 per day,
//  "If temperatures reached 95 F for more than 15 minutes, subtract 10 points", cap 0 and 100; bands "0 to 30 low,
//  40 to 50 moderate, 60 or above high". 70-85 F = 21.1-29.4 C (DIFF: spec had 21-30). 95 F = 35 C.
//  Start index after initiation is 60, not 0 or 20 (DIFF: spec left it open).
// MacHardy W.E., Gadoury D.M. 1989. Phytopathology 79: 304-310 (APS back-issue PDF, read as page images):
//  Table 1, p. 307: "Mills/a - 3: y = 86.3749 - 18.0034x + 1.5703x^2 - 0.062x^3 + (9.198E-04)x^4", y = minimum hours of
//  leaf wetness for infection, x = mean temperature during wetting (C). Fig. 1H, p. 306 plots it for 4-26 C.
//  p. 309: "Our system does not distinguish between light, moderate, and heavy infection periods", so the paper gives
//  no moderate or severe column: only `light` is filled (DIFF: spec expected three levels).
//  p. 309 also cites Jones et al. for counting hours of RH >= 90 % as wet.
// Downy mildew 3-10 rule: FAO 2020, "Integrated pest management of major pests and diseases of grapevine, pepper and
//  tomato in North Macedonia" (TCP/RER/3705), doi 10.4060/cb0814en, PDF read at https://openknowledge.fao.org/server/api/core/bitstreams/4dd86e85-2c17-49a8-a579-c25f6bcf0573/content, pp. 7-8: "the 3-10 rule (10:10:10) ...
//  three conditions that have to be met during the 24 hours: at least 10 cm of shoot growth, 10 mm rainfall and
//  temperatures of 10"; p. 7 "rainfall of at least 10 mm in a 24-hour period". Window = 24 h (DIFF: spec had 24-48 h,
//  which only a trade article states). Baldacci 1947 and Rossi et al. 2008 not read; the FAO page does not name them.
// Sentelhas P.C. et al. 2008, Agric. For. Meteorol. 148: 392-400: abstract read, it tests a "constant RH threshold
//  (RH >= 90%)" for leaf wetness; full text not read.

export interface Sourced<T> {
  value: T;
  source: string;
  verified: boolean;
}

/** Sources for the plain constants below. verified = false means the original was not read in this task. */
export const PARAM_SOURCES: Record<string, { source: string; verified: boolean }> = {
  GDD_BASE_C: {
    source: "Spec 2026-11-20 (Winkler et al. 1974 for vine base 10 C; 40 F = 4.5 C common in fruit phenology), original not read; privremeno, čeka potvrdu agronoma",
    verified: false,
  },
  GDD_VINE_TMAX_CAP_C: {
    source: "Winkler et al. 1974 as cited by spec 2026-11-20, original not read; privremeno, čeka potvrdu agronoma",
    verified: false,
  },
  PAR: {
    source: "McCree 1972 as cited by spec 2026-11-20 (PAR share 0.48, 4.57 umol/J), original not read; privremeno, čeka potvrdu agronoma",
    verified: false,
  },
  ENSEMBLE_FROST_C: {
    source: "FAO 2005 Frost protection (Snyder, de Melo-Abreu) as cited by spec 2026-11-20, original not read; privremeno, čeka potvrdu agronoma",
    verified: false,
  },
  FROST_NIGHT_SHARE: { source: "Project cut-offs (owner's lead, 2026-11-24), no published source; privremeno, čeka potvrdu agronoma", verified: false },
  DRY_AIR_VPD_KPA: { source: "Project threshold from spec 2026-11-20, no published source; privremeno, čeka potvrdu agronoma", verified: false },
  WET_RH: {
    source:
      "Sentelhas et al. 2008, Agric. For. Meteorol. 148: 392-400, abstract only (constant RH >= 90% threshold), full text not read; privremeno, čeka potvrdu agronoma",
    verified: false,
  },
  WET_BREAK_JOIN_H: {
    source: "Project choice 2026-11-20 (dry break of 8 h or less joins wet events), no published source; privremeno, čeka potvrdu agronoma",
    verified: false,
  },
  SOIL_ROOT: {
    source: "FAO-56 1998, Table 19 (loam FC-WP 0.13-0.18) and Table 22 (Zr 1.0-2.0 m low end), https://www.fao.org/4/x0490e/x0490e00.htm",
    verified: true,
  },
  EFFECTIVE_RAIN: {
    source: "FAO-56 1998, ch. 8 water balance text (rain below about 0.2 ETo ignored), https://www.fao.org/4/x0490e/x0490e0e.htm",
    verified: true,
  },
  DISEASE_MONTHS: {
    source: "Project choice 2026-11-20 for the months each disease rule runs (3-10 April-June, UC Davis April-September, Mills March-June), no published source read; privremeno, čeka potvrdu agronoma",
    verified: false,
  },
  IRRIGATION_SEASON: {
    source: "Spec 2026-11-20, season Apr-Sep, balance reset 1 March, project choice; privremeno, čeka potvrdu agronoma",
    verified: false,
  },
};

// Growing degree days (daily max(0, (Tmax + Tmin)/2 - base)). Provisional.
export const GDD_BASE_C: Record<string, number> = {
  vinova_loza: 10,
  maslina: 10,
  jabuka: 4.5,
  kruska: 4.5,
  sljiva: 4.5,
  dunja: 4.5,
  breskva: 4.5,
};
export const GDD_VINE_TMAX_CAP_C = 30;

// Daily light integral: DLI [mol/m2/d] = shortwave MJ/m2/d x PAR_SHARE x PAR_MOL_PER_MJ.
export const PAR_SHARE = 0.48;
export const PAR_MOL_PER_MJ = 4.57;

export const ENSEMBLE_FROST_C = 2; // ensemble member counts as ground-frost risk when its 2 m minimum is <= +2 C (privremeno, FAO 2005 as cited, not read). Texts never call this air frost: air frost is Tmin <= 0 C (weather block) and <= -2 C (warnings)
export const DRY_AIR_VPD_KPA = 3;
/** Share of ensemble members with a frost night: from `umjereno` the night is UMJERENO, from `visoko` VISOKO, below NISKO. */
export const FROST_NIGHT_SHARE = { umjereno: 0.2, visoko: 0.5 };

export const WET_RH = 90;
export const WET_BREAK_JOIN_H = 8; // a dry break of 8 h or less joins events

export const DOWNY_310 = {
  months: [4, 5, 6],
  tMeanC: 10,
  rainMm: 10,
  windowDays: 1, // 24 h window, FAO 2020 p. 8
  source:
    "3-10 rule (10:10:10): shoot >= 10 cm, mean T >= 10 C, rain >= 10 mm during 24 h; FAO 2020, Integrated pest management ... North Macedonia, pp. 7-8, PDF read at https://openknowledge.fao.org/server/api/core/bitstreams/4dd86e85-2c17-49a8-a579-c25f6bcf0573/content (doi 10.4060/cb0814en). Baldacci 1947 and Rossi et al. 2008 not read. Privremeno, čeka potvrdu agronoma.",
  enabled: true,
};

export const POWDERY_UCD = {
  months: [4, 5, 6, 7, 8, 9],
  startDays: 3,
  minHours: 6,
  lowC: 21.1, // 70 F
  highC: 29.4, // 85 F
  add: 20,
  sub: 10,
  hotC: 35, // 95 F
  hotSub: 10,
  startIndex: 60,
  bands: { nisko: [0, 30], umjereno: [40, 50], visoko: [60, 100] } as {
    nisko: [number, number];
    umjereno: [number, number];
    visoko: [number, number];
  },
  source:
    "UC Davis powdery mildew risk index (Gubler et al. 1999 per spec); rules read 2026-11-22 on UC IPM Grape Powdery Mildew, Risk Index (page text updated 12/14), https://ipm.ucanr.edu/agriculture/grape/powdery-mildew/",
  enabled: true,
};

// Minimum leaf-wetness hours for an apple scab ascospore infection, revised Mills (MacHardy & Gadoury 1989,
// Table 1 "Mills/a - 3"), evaluated at whole degrees from the polynomial printed in the paper and rounded to 0.1 h.
// Valid 4-26 C only (range of Fig. 1H). Only the light column exists in the paper.
const MILLS_LIGHT_POLY = [86.3749, -18.0034, 1.5703, -0.062, 9.198e-4];
export const SCAB_MILLS: {
  months: number[];
  table: { tC: number; light: number; moderate?: number; severe?: number }[];
  source: string;
  enabled: boolean;
} = {
  months: [3, 4, 5, 6],
  table: Array.from({ length: 23 }, (_, i) => {
    const tC = i + 4;
    const light = MILLS_LIGHT_POLY.reduce((s, k, n) => s + k * tC ** n, 0);
    return { tC, light: Math.round(light * 10) / 10 };
  }),
  source:
    "MacHardy & Gadoury 1989, Phytopathology 79: 304-310, Table 1 p. 307 (Mills/a - 3 polynomial), Fig. 1H p. 306; no moderate or severe column in the paper",
  enabled: true,
};

export interface CropWater {
  kcIni: number;
  kcMid: number;
  kcEnd: number;
  p: number;
  start: string; // "MM-DD"
  lengths: [number, number, number, number]; // ini, dev, mid, late days, FAO-56 Table 11
  source: string;
}

type Lengths = [number, number, number, number];
const pome = (lengths: Lengths, row: string): CropWater => ({
  kcIni: 0.45, kcMid: 0.95, kcEnd: 0.7, p: 0.5, start: "03-01", lengths,
  source: `FAO-56 1998, Table 12 (apples, cherries, pears, no ground cover, killing frost), Table 22 (p), Table 11 (${row})`,
});
const stone = (lengths: Lengths, row: string): CropWater => ({
  kcIni: 0.45, kcMid: 0.9, kcEnd: 0.65, p: 0.5, start: "03-01", lengths,
  source: `FAO-56 1998, Table 12 (apricots, peaches, stone fruit, no ground cover, killing frost), Table 22 (p), Table 11 (${row})`,
});
const HIGH_LAT = "Deciduous Orchard, High Latitudes, March";
const LOW_LAT = "Deciduous Orchard, Low Latitudes, March";

// The 7 older crops only; the newer 7 get "uskoro".
export const CROP_WATER: Record<string, CropWater> = {
  jabuka: pome([20, 70, 90, 30], HIGH_LAT),
  kruska: pome([20, 70, 90, 30], HIGH_LAT),
  dunja: pome([20, 70, 90, 30], `${HIGH_LAT}; quince has no row, apple/pear row used`),
  sljiva: stone([20, 70, 90, 30], HIGH_LAT),
  breskva: stone([20, 70, 120, 60], `${LOW_LAT}, coast`),
  vinova_loza: {
    kcIni: 0.3, kcMid: 0.7, kcEnd: 0.45, p: 0.45, start: "04-01", lengths: [30, 60, 40, 80],
    source: "FAO-56 1998, Table 12 (grapes, wine), Table 22 (p), Table 11 (Grapes, Mid Latitudes (wine), April)",
  },
  maslina: {
    kcIni: 0.65, kcMid: 0.7, kcEnd: 0.7, p: 0.65, start: "03-01", lengths: [30, 90, 60, 90],
    source: "FAO-56 1998, Table 12 (olives, 40-60% ground cover), Table 22 (p), Table 11 (Olives, Mediterranean, March)",
  },
};

export const SOIL_TAW_M3M3 = 0.14;
export const ROOT_DEPTH_M = 1.0;
export const EFFECTIVE_RAIN_ET0_SHARE = 0.2;
export const IRRIGATION_MONTHS = [4, 5, 6, 7, 8, 9];
export const BALANCE_START = "03-01";
