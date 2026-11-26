import { describe, expect, it } from "vitest";
import type { Zone } from "../data/suitability";
import type { CropConfig } from "../analysis/advice";
import type { ParcelDay } from "../analysis/parcelday";
import type { AgroDay } from "../map/api";
import { weekAdvice, zoneAdvice } from "./advice";

const zone = (means: Record<string, number | null>, values: Record<string, number | null> = {}): Zone => ({ factor_means: means, values }) as unknown as Zone;
const OK = { frost: 0.9, chill: 0.9, precip: 0.9, humidity: 0.9, soil: 0.9, slope: 0.9, elevation: 0.9, aspect: 0.9 };
const breskva: CropConfig = { region: "south", late_frost_cap: { key: "late_frost_0401", min_share: 0.5, max_score: 50 }, chill_portions_p10: { ideal: [40, 999] } };
const BAD = /—|undefined|NaN|(^|\s)će\s/;
const lines = (a: ReturnType<typeof zoneAdvice>) => [a.verdict, a.riskLine, a.watchLine].filter((x): x is string => x !== null);

describe("zoneAdvice", () => {
  it("frost line names the date and share", () => {
    const a = zoneAdvice({ cropLabel: "Breskva", cropId: "breskva", score: 48, zone: zone(OK, { late_frost_0401_pct: 62 }), crop: breskva });
    expect(a.riskLine).toContain("1. aprila");
    expect(a.riskLine).toContain("62 %");
    expect(a.verdict).toContain("kasni mraz");
  });
  it("null zone has no risk line", () => {
    const a = zoneAdvice({ cropLabel: "Maslina", cropId: "maslina", score: 60, zone: null, crop: {} });
    expect(a.riskLine).toBeNull();
    expect(a.verdict).toContain("srednje");
  });
  it("no risk says so", () => {
    const a = zoneAdvice({ cropLabel: "Maslina", cropId: "maslina", score: 90, zone: zone(OK), crop: {} });
    expect(a.riskLine).toBe("Nema izraženog rizika za ovu kulturu ovdje.");
    expect(a.verdict).toContain("Nema izraženog ograničenja");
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
    const a = zoneAdvice({ cropLabel: "Trešnja", cropId: "tresnja", score: 70, zone: zone({ ...OK, soil: 0.4 }, { late_frost_0415_pct: 5 }), crop, month: 4 });
    expect(a.watchLine).toBe("Od 15. aprila pazite na mraz.");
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
  it("quiet week", () => {
    const l = weekAdvice(week());
    expect(l).toHaveLength(3);
    expect(l[1]).toBe("Bez mraza i vrućine u narednih 7 dana.");
    expect(l[2]).toBe("Zalijevanje nije potrebno ove sedmice.");
  });
  it("names dry days and none", () => {
    const rainy = week({ days7: week().days7.map((d, i) => (i === 1 ? { ...d, rainMm: 8 } : d)) });
    expect(weekAdvice(rainy)[0]).toBe("Suhi dani za rad: Pon, Sri, Čet, Pet, Sub, Ned.");
    expect(weekAdvice(week({ days7: week().days7.map((d) => ({ ...d, rainMm: 9 })) }))[0]).toBe("Nema suhih dana za rad u narednih 7 dana.");
  });
  it("ensemble frost night", () => {
    const l = weekAdvice(week({ frostNights: [{ date: "2026-05-07", members: 50, below: 20, share: 0.4, soilFrost: false, sensitive: true }] }));
    expect(l[1]).toContain("u noći sa srijede na četvrtak");
  });
  it("newer crop has no irrigation or disease line", () => {
    const l = weekAdvice(week({ cropId: "smokva", warnings: { warnings: [], noRules: true, diseaseRules: false, disabled: [] }, irrigation: { kind: "uskoro" } }));
    expect(l).toHaveLength(2);
    expect(l.join(" ")).not.toMatch(/alij|plamenja|pepelnic|krastav/i);
  });
  it("disease line carries the advisor note", () => {
    const w = { kind: "plamenjaca" as const, level: "umjereno" as const, dates: ["2026-05-06"], source: "x", forecast: true };
    const l = weekAdvice(week({ warnings: { warnings: [w], noRules: false, diseaseRules: true, disabled: [] } }));
    expect(l[1]).toContain("plamenjač");
    expect(l[1]).toContain("savjetodavcem");
  });
  it("irrigation soon", () => {
    const l = weekAdvice(week({ irrigation: { kind: "soon", inDays: 1, amountMm: 20, skippedDays: 0, soilWaterShare: 0.4 } }));
    expect(l[2]).toBe("Zalijte sutra, oko 20 mm.");
  });
  it("all lines clean", () => {
    for (const l of weekAdvice(week({ irrigation: { kind: "now", amountMm: 15, skippedDays: 0, soilWaterShare: 0.4 } }))) expect(l).not.toMatch(BAD);
  });
});
