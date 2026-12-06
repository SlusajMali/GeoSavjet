import { describe, expect, it } from "vitest";
import type { Zone } from "../data/suitability";
import type { CropConfig } from "../analysis/advice";
import type { ParcelDay } from "../analysis/parcelday";
import type { AgroDay } from "../map/api";
import { weekAdvice, zoneAdvice } from "./advice";
import { todayItems } from "./parcelday";
import { ADVISOR_NOTE } from "./warnings";

const zone = (means: Record<string, number | null>, values: Record<string, number | null> = {}): Zone => ({ factor_means: means, values }) as unknown as Zone;
const OK = { frost: 0.9, chill: 0.9, precip: 0.9, humidity: 0.9, soil: 0.9, slope: 0.9, elevation: 0.9, aspect: 0.9 };
const breskva: CropConfig = { region: "south", late_frost_cap: { key: "late_frost_0401", min_share: 0.5, max_score: 50 }, chill_portions_p10: { ideal: [40, 999] } };
const BAD = /\u2014|undefined|NaN|(^|\s)će\s/;
const lines = (a: ReturnType<typeof zoneAdvice>) => [a.verdict, a.riskLine, a.watchLine].filter((x): x is string => x !== null);

describe("zoneAdvice on model v2 zones", () => {
  const v2 = (limiting: string | null, values: Record<string, number | null> = {}, cls = "S2") => ({ class: cls, limiting, rating_means: {}, values }) as unknown as Zone;
  it("frost line gives the share of years without a fixed date (the bloom window moves with elevation)", () => {
    const a = zoneAdvice({ cropLabel: "Breskva", cropId: "breskva", score: 60, zone: v2("frost", { late_frost_pct: 34.4 }), crop: { frost: { start: [3, 20] } } });
    expect(a.riskLine).toBe("Kasni mraz u vrijeme cvjetanja pogađa ovo mjesto u oko 34 % godina, a tada je cvijet osjetljiv. U proljeće pratite prognozu.");
    expect(a.verdict).toBe("Breskva ovdje: pogodno uz ograničenja.");
  });
  it("stony or shallow soil, forest, and a limit without advice text", () => {
    expect(zoneAdvice({ cropLabel: "Maslina", cropId: "maslina", score: 60, zone: v2("leptosol"), crop: {} }).riskLine).toBe("Zemljište je ovdje plitko ili kamenito. Prije sadnje provjerite dubinu tla na licu mjesta.");
    expect(zoneAdvice({ cropLabel: "Maslina", cropId: "maslina", score: 60, zone: v2("ph"), crop: {} }).riskLine).toContain("pH tla");
    expect(zoneAdvice({ cropLabel: "Orah", cropId: "orah", score: 60, zone: v2("forest"), crop: {} }).riskLine).toBe("Ovdje raste šuma, pa bi prije sadnje trebalo krčenje.");
    expect(zoneAdvice({ cropLabel: "Orah", cropId: "orah", score: 60, zone: v2("gdd"), crop: {} }).riskLine).toBeNull();
    expect(zoneAdvice({ cropLabel: "Orah", cropId: "orah", score: 90, zone: v2(null, {}, "S1"), crop: {} }).riskLine).toBe("Nema izraženog rizika za ovu kulturu ovdje.");
  });
  it("chill uses the v2 criteria limit of the crop", () => {
    const a = zoneAdvice({ cropLabel: "Breskva", cropId: "breskva", score: 60, zone: v2("chill", { chill_cp_p10: 31.4 }), crop: { criteria: { chill: { ideal: [40, 999] } } } });
    expect(a.riskLine).toBe("Zime ovdje daju oko 31 hladnih jedinica, a breskva traži bar 40.");
  });
});

describe("zoneAdvice", () => {
  it("frost line names the date and share", () => {
    const a = zoneAdvice({ cropLabel: "Breskva", cropId: "breskva", score: 48, zone: zone(OK, { late_frost_0401_pct: 62 }), crop: breskva });
    expect(a.riskLine).toContain("1. aprila");
    expect(a.riskLine).toContain("62 %");
    expect(a.verdict).not.toMatch(/ograničenj/);
  });
  it("null zone has no risk line", () => {
    const a = zoneAdvice({ cropLabel: "Maslina", cropId: "maslina", score: 60, zone: null, crop: {} });
    expect(a.riskLine).toBeNull();
    expect(a.verdict).toContain("pogodno uz ograničenja");
  });
  it("all factor means null: no limit and no risk claim", () => {
    const a = zoneAdvice({ cropLabel: "Dunja", cropId: "dunja", score: 60, zone: zone({ frost: null, soil: null }), crop: {} });
    expect(a.riskLine).toBeNull();
    // the verdict is the band alone ("uz ograničenja" is the FAO S2 class name, not a claim about a factor)
    expect(a.verdict).toBe("Dunja ovdje: pogodno uz ograničenja.");
    expect(a.verdict).not.toMatch(/rizik/);
  });
  it("no risk says so", () => {
    const a = zoneAdvice({ cropLabel: "Maslina", cropId: "maslina", score: 90, zone: zone(OK), crop: {} });
    expect(a.riskLine).toBe("Nema izraženog rizika za ovu kulturu ovdje.");
    expect(a.verdict).toBe("Maslina ovdje: vrlo pogodno.");
  });
  it("chill line has both numbers", () => {
    const a = zoneAdvice({ cropLabel: "Breskva", cropId: "breskva", score: 60, zone: zone({ ...OK, chill: 0.3 }, { chill_cp_p10: 31.4 }), crop: breskva });
    expect(a.riskLine).toContain("31");
    expect(a.riskLine).toContain("40");
  });
  it("planting item from advice.json shows in its month and region only", () => {
    const south = zoneAdvice({ cropLabel: "Breskva", cropId: "breskva", score: 80, zone: zone(OK), crop: breskva, month: 11 });
    expect(south.watchLine).toContain("južnim");
    const cont = zoneAdvice({ cropLabel: "Breskva", cropId: "breskva", score: 80, zone: zone(OK), crop: { region: "north" }, month: 11 });
    expect(cont.watchLine).toContain("kontinentalne");
    expect(zoneAdvice({ cropLabel: "Dunja", cropId: "dunja", score: 80, zone: zone(OK), crop: { region: "north" }, month: 11 }).watchLine).toBeNull();
  });
  it("frost watch line when frost is not the main risk", () => {
    const crop = { late_frost_cap: { key: "late_frost_0415", min_share: 0.3, max_score: 50 } };
    const a = zoneAdvice({ cropLabel: "Trešnja", cropId: "tresnja", score: 70, zone: zone({ ...OK, soil: 0.4 }, { late_frost_0415_pct: 5 }), crop, month: 3 });
    expect(a.watchLine).toBe("Od 15. aprila pazite na mraz.");
    for (const month of [4, 11, undefined]) {
      expect(zoneAdvice({ cropLabel: "Trešnja", cropId: "tresnja", score: 70, zone: zone({ ...OK, soil: 0.4 }, { late_frost_0415_pct: 5 }), crop, month }).watchLine).toBeNull();
    }
  });
  it("every string is clean", () => {
    for (const k of ["frost", "chill", "precip", "soil", "slope", "elevation", "aspect"]) {
      const a = zoneAdvice({ cropLabel: "Dunja", cropId: "dunja", score: 50, zone: zone({ ...OK, [k]: 0.2 }), crop: {}, month: 5 });
      for (const l of lines(a)) expect(l).not.toMatch(BAD);
    }
  });
});

const D = (date: string, o: Partial<AgroDay> = {}): AgroDay => ({ date, minC: 8, maxC: 20, rainMm: 0, et0Mm: 2, sunshineS: 0, radiationMJ: 0, past: false, ...o });
const none = { kind: "none", skippedDays: 0, soilWaterShare: 0.5 } as const;
const week = (o: Partial<ParcelDay> = {}): ParcelDay => ({
  today: "2026-05-04",
  cropId: "vinova_loza",
  days7: ["04", "05", "06", "07", "08", "09", "10"].map((d) => D(`2026-05-${d}`)),
  warnings: { warnings: [], noRules: false, diseaseRules: true, disabled: [] },
  irrigation: none,
  frostNights: [],
  ensembleMembers: 0,
  gdd: null,
  ...o,
});

describe("weekAdvice", () => {
  it("quiet week, no calm line without the ensemble", () => {
    expect(weekAdvice(week({ ensembleMembers: 0 }))).toHaveLength(2);
  });
  it("quiet week", () => {
    const l = weekAdvice(week({ ensembleMembers: 50 }));
    expect(l).toHaveLength(3);
    expect(l[1]).toBe("Ni mraza ni dana iznad 35 °C u narednih 7 dana.");
    expect(l[2]).toBe("Zalijevanje nije potrebno ove sedmice.");
  });
  it("names dry days and none", () => {
    const rainy = week({ days7: week().days7.map((d, i) => (i === 1 ? { ...d, rainMm: 8 } : d)) });
    expect(weekAdvice(rainy)[0]).toBe("Suhi dani za rad: ponedjeljak, srijeda, četvrtak, petak, subota, nedjelja.");
    expect(weekAdvice(week({ days7: week().days7.map((d) => ({ ...d, rainMm: 9 })) }))[0]).toBe("Nema suhih dana za rad u narednih 7 dana.");
  });
  it("ensemble frost night", () => {
    const night = week({ ensembleMembers: 50, frostNights: [{ date: "2026-05-07", members: 50, below: 20, share: 0.4, soilFrost: false, sensitive: true }] });
    const l = weekAdvice(night);
    const card = todayItems(night).find((x) => x.kind === "frostheat")!;
    expect(l[1]).toBe(card.body);
    expect(l[1]).toContain("mraz pri tlu je moguć, oko 40 % varijanti");
  });
  it("newer crop has no irrigation or disease line", () => {
    const l = weekAdvice(week({ ensembleMembers: 50, cropId: "smokva", warnings: { warnings: [], noRules: true, diseaseRules: false, disabled: [] }, irrigation: { kind: "uskoro" } }));
    expect(l).toHaveLength(2);
    expect(l.join(" ")).not.toMatch(/alij|plamenja|pepelnic|krastav/i);
  });
  it("disease line carries the advisor note", () => {
    const w = { kind: "plamenjaca" as const, level: "umjereno" as const, dates: ["2026-05-06"], source: "x", forecast: true };
        const d = week({ days7: week().days7.map((x) => (x.date === "2026-05-06" ? { ...x, rainMm: 12 } : x)), warnings: { warnings: [w], noRules: false, diseaseRules: true, disabled: [] } });
    const l = weekAdvice(d);
    expect(l[1]).toBe(`${todayItems(d)[0].body} ${ADVISOR_NOTE}`);
    expect(l[1]).toContain("3-10");
  });
  it("irrigation soon", () => {
    const l = weekAdvice(week({ ensembleMembers: 50, irrigation: { kind: "soon", inDays: 1, amountMm: 20, skippedDays: 0, soilWaterShare: 0.4 } }));
    expect(l[2]).toBe("Zalijte sutra, oko 20 mm.");
  });
  it("all lines clean", () => {
    for (const l of weekAdvice(week({ irrigation: { kind: "now", amountMm: 15, skippedDays: 0, soilWaterShare: 0.4 } }))) expect(l).not.toMatch(BAD);
  });
});
