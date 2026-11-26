import { describe, expect, it } from "vitest";
import type { Zone } from "../data/suitability";
import type { ParcelDay } from "../analysis/parcelday";
import { dayPhrase, doLines, limitLine, panelVerdict, riskLine, spotLines, waterLine } from "./resultadvice";

const BAD = /—|undefined|NaN|\bzrak\b/;
const zone = (means: Record<string, number | null>, values: Record<string, number | null> = {}) => ({ factor_means: means, values }) as unknown as Zone;
const OK = { frost: 0.9, chill: 0.9, precip: 0.9, humidity: 0.9, soil: 0.9, slope: 0.9, elevation: 0.9, aspect: 0.9 };
const crop = { late_frost_0401: {} };
const day = (over: Partial<ParcelDay> = {}): ParcelDay =>
  ({ today: "2026-12-01", cropId: "vinova_loza", days7: [], warnings: { warnings: [], noRules: false, diseaseRules: true, disabled: [] }, irrigation: { kind: "none", skippedDays: 0, soilWaterShare: 1 }, frostNights: [], ensembleMembers: 0, gdd: null, ...over }) as ParcelDay;
const d = (date: string, rainMm: number | null, et0Mm: number | null) => ({ date, minC: 3, maxC: 12, rainMm, et0Mm, sunshineS: null, radiationMJ: null, past: false });

describe("dayPhrase", () => {
  it("full day name in the accusative with the date", () => {
    expect(dayPhrase("2026-12-02")).toBe("u srijedu 2. decembra");
    expect(dayPhrase("2026-12-06")).toBe("u nedjelju 6. decembra");
    expect(dayPhrase("2026-12-05")).toBe("u subotu 5. decembra");
    expect(dayPhrase("2026-12-07")).toBe("u ponedjeljak 7. decembra");
  });
});

describe("panelVerdict", () => {
  it("names crop, share and the best place", () => {
    expect(panelVerdict({ cropId: "vinova_loza", sharePct: 38, bestRank: 1 })).toBe("Dobro mjesto za vinovu lozu: 38 % opštine je pogodno, najbolje je mjesto 1 na karti.");
  });
  it("small and tiny shares", () => {
    expect(panelVerdict({ cropId: "maslina", sharePct: 12, bestRank: 1 })).toMatch(/^Ograničeno mjesto za/);
    expect(panelVerdict({ cropId: "maslina", sharePct: 0, bestRank: 2 })).toContain("manje od 1 %");
  });
});

describe("doLines", () => {
  it("two lines, the second follows the limiting factor", () => {
    const l = doLines({ bestRank: 1, bestAreaM2: 120000, bestScore: 84.4, zone: zone({ ...OK, frost: 0.4 }), crop });
    expect(l).toHaveLength(2);
    expect(l[0]).toContain("mjesta 1");
    expect(l[0]).toContain("84 od 100");
    expect(l[1]).toContain("kotline");
  });
  it("no zone breakdown: generic check on the ground", () => {
    expect(doLines({ bestRank: 1, bestAreaM2: 5000, bestScore: 70, zone: null, crop })[1]).toContain("na terenu");
  });
});

describe("limitLine", () => {
  it("late frost as years of ten", () => {
    expect(limitLine(zone({ ...OK, frost: 0.5 }, { late_frost_0401_pct: 30 }), crop)).toBe("Kasni mraz poslije 1. aprila: u prošlim godinama bio je u 3 od 10 godina.");
  });
  it("other factor, none, unknown", () => {
    expect(limitLine(zone({ ...OK, soil: 0.3 }), crop)).toBe("Najveće ograničenje je pH tla.");
    expect(limitLine(zone(OK), crop)).toContain("ne ograničava");
    expect(limitLine(null, crop)).toBeNull();
  });
});

describe("waterLine", () => {
  it("rain above evaporation", () => {
    expect(waterLine(day({ days7: [d("2026-12-01", 22, 9)] }))).toBe("Kiša 22 mm, isparavanje 9 mm, zalivanje nije potrebno.");
  });
  it("evaporation above rain in season, no watering amount", () => {
    const t = waterLine(day({ days7: [d("2026-07-01", 2, 30)] }));
    expect(t).toBe("Kiša 2 mm, isparavanje 30 mm, suša je moguća.");
    expect(t).not.toMatch(/Zalij/);
  });
  it("gap said plainly", () => expect(waterLine(day())).toContain("nemamo podatak"));
});

describe("riskLine", () => {
  it("frost night with share and day", () => {
    const n = { date: "2026-12-02", members: 50, below: 20, share: 0.43, soilFrost: false, sensitive: false };
    expect(riskLine(day({ frostNights: [n] }))).toBe("Mraz (vazduh na 2 m) u srijedu 2. decembra, oko 40 %.");
  });
  it("calm week", () => expect(riskLine(day())).toContain("nema izraženog rizika"));
  it("no banned characters", () => {
    for (const t of [riskLine(day()), waterLine(day()), panelVerdict({ cropId: "jabuka", sharePct: 50, bestRank: 1 })]) expect(t).not.toMatch(BAD);
  });
});

describe("spotLines", () => {
  it("score band and the limiting factor of the spot", () => {
    const l = spotLines(88.4, zone({ ...OK, soil: 0.3 }), crop);
    expect(l[0]).toBe("Ocjena ove tačke je 88 od 100, vrlo dobar izbor za sadnju.");
    expect(l[1]).toContain("pH tla");
    expect(spotLines(62, null, crop)[0]).toContain("uz oprez");
  });
});
