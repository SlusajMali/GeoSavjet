import { describe, expect, it } from "vitest";
import type { Zone } from "../data/suitability";
import type { ParcelDay } from "../analysis/parcelday";
import { dayPhrase, doLines, limitLine, riskLine, spotLines, waterLine } from "./resultadvice";

const BAD = /—|undefined|NaN|\bzrak\b/;
const v2 = (limiting: string | null, cls = "S2", values: Record<string, number | null> = {}) => ({ class: cls, limiting, rating_means: {}, values }) as unknown as Zone;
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

describe("doLines", () => {
  it("two lines, the second follows the limiting factor", () => {
    const l = doLines({ bestRank: 1, bestAreaM2: 120000, bestScore: 84.4, zone: v2("frost") });
    expect(l).toHaveLength(2);
    expect(l[0]).toContain("mjesta 1");
    expect(l[0]).toContain("84 od 100");
    expect(l[1]).toContain("kotline");
  });
  it("no zone breakdown: generic check on the ground", () => {
    expect(doLines({ bestRank: 1, bestAreaM2: 5000, bestScore: 70, zone: null })[1]).toContain("na terenu");
  });
});

describe("limitLine", () => {
  const criteria = [{ code: 5, id: "frost", label_bs: "kasni proljećni mraz" }, { code: 11, id: "slope", label_bs: "nagib terena" }, { code: 17, id: "forest", label_bs: "šuma, potrebno krčenje" }];
  it("names the limiting factor with its label from index.json", () => {
    expect(limitLine(v2("slope"), criteria)).toBe("Najviše ograničava: nagib terena.");
    expect(limitLine(v2("forest"), criteria)).toBe("Najviše ograničava: šuma, potrebno krčenje.");
  });
  it("adds the late-frost history in years of ten", () => {
    expect(limitLine(v2("frost", "S2", { late_frost_pct: 28 }), criteria)).toBe("Najviše ograničava: kasni proljećni mraz. U prošlim godinama bio je u 3 od 10 godina.");
    expect(limitLine(v2("frost", "S2", { late_frost_pct: 2 }), criteria)).toBe("Najviše ograničava: kasni proljećni mraz. U prošlim godinama rijetko se javljao.");
  });
  it("S1 without a limit says so; S2 without a limit or without labels says nothing", () => {
    expect(limitLine(v2(null, "S1"), criteria)).toBe("Nijedan faktor ovdje ne ograničava ocjenu.");
    expect(limitLine(v2(null, "S2"), criteria)).toBeNull();
    expect(limitLine(v2("slope"))).toBeNull();
    expect(limitLine(null, criteria)).toBeNull();
  });
});

describe("spotLines (FAO bands)", () => {
  it("says what the point's score means in class words", () => {
    expect(spotLines(80, null)[0]).toBe("Ocjena ove tačke je 80 od 100, vrlo pogodno za sadnju.");
    expect(spotLines(60, null)[0]).toBe("Ocjena ove tačke je 60 od 100, pogodno uz ograničenja.");
    expect(spotLines(30, null)[0]).toBe("Ocjena ove tačke je 30 od 100, manje pogodno, provjerite na terenu.");
    expect(spotLines(10, null)[0]).toBe("Ocjena ove tačke je 10 od 100, nepogodno za sadnju.");
  });
  it("the class of the cell wins over the score (worst factor)", () => {
    expect(spotLines(80, null, 3)[0]).toBe("Ocjena ove tačke je 80 od 100, manje pogodno, provjerite na terenu.");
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
    expect(riskLine(day({ frostNights: [n] }))).toBe("Hladna noć blizu nule (do +2 °C na 2 m), mraz pri tlu je moguć, u srijedu 2. decembra, oko 40 % varijanti.");
  });
  it("calm week", () => expect(riskLine(day())).toContain("nema izraženog rizika"));
  it("no banned characters", () => {
    for (const t of [riskLine(day()), waterLine(day())]) expect(t).not.toMatch(BAD);
  });
});

describe("spotLines", () => {
  it("score band and the limiting factor of the spot", () => {
    const l = spotLines(88.4, v2("ph"));
    expect(l[0]).toBe("Ocjena ove tačke je 88 od 100, vrlo pogodno za sadnju.");
    expect(l[1]).toContain("pH tla");
    expect(spotLines(62, null)[0]).toContain("pogodno uz ograničenja");
  });
});
