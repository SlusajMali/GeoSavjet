import { describe, expect, it } from "vitest";
import type { Zone } from "../data/suitability";
import type { CropConfig } from "../analysis/advice";
import type { ParcelDay } from "../analysis/parcelday";
import type { AgroDay } from "../map/api";
import { weekAdvice, zoneAdvice } from "./advice";
import { todayItems } from "./parcelday";
import { ADVISOR_NOTE } from "./warnings";

const v2 = (limiting: string | null, values: Record<string, number | null> = {}, cls = "S2") => ({ class: cls, limiting, rating_means: {}, values }) as unknown as Zone;
const breskva: CropConfig = { region: "south" };
const BAD = /\u2014|undefined|NaN|(^|\s)će\s/;
const lines = (a: ReturnType<typeof zoneAdvice>) => [a.verdict, a.riskLine, a.watchLine].filter((x): x is string => x !== null);

describe("zoneAdvice on model v2 zones", () => {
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
  it("null zone has no risk line", () => {
    const a = zoneAdvice({ cropLabel: "Maslina", cropId: "maslina", score: 60, zone: null, crop: {} });
    expect(a.riskLine).toBeNull();
    expect(a.verdict).toContain("pogodno uz ograničenja");
  });
  it("S2 zone without a limiting factor: no risk claim", () => {
    const a = zoneAdvice({ cropLabel: "Dunja", cropId: "dunja", score: 60, zone: v2(null), crop: {} });
    expect(a.riskLine).toBeNull();
    // the verdict is the band alone ("uz ograničenja" is the FAO S2 class name, not a claim about a factor)
    expect(a.verdict).toBe("Dunja ovdje: pogodno uz ograničenja.");
    expect(a.verdict).not.toMatch(/rizik/);
  });
  it("planting item from advice.json shows in its month and region only", () => {
    const south = zoneAdvice({ cropLabel: "Breskva", cropId: "breskva", score: 80, zone: v2(null, {}, "S1"), crop: breskva, month: 11 });
    expect(south.watchLine).toContain("južnim");
    const cont = zoneAdvice({ cropLabel: "Breskva", cropId: "breskva", score: 80, zone: v2(null, {}, "S1"), crop: { region: "north" }, month: 11 });
    expect(cont.watchLine).toContain("kontinentalne");
    expect(zoneAdvice({ cropLabel: "Dunja", cropId: "dunja", score: 80, zone: v2(null, {}, "S1"), crop: { region: "north" }, month: 11 }).watchLine).toBeNull();
  });
  it("S1 zone whose limit is rated 85 or more: no risk line of that limit", () => {
    const zone = { class: "S1", limiting: "slope", rating_means: { slope: 94 }, values: {} } as unknown as Zone;
    expect(zoneAdvice({ cropLabel: "Vinova loza", cropId: "vinova_loza", score: 90, zone, crop: {} }).riskLine).toBe("Nema izraženog rizika za ovu kulturu ovdje.");
  });
  it("aspect line uses the plain wording", () => {
    expect(zoneAdvice({ cropLabel: "Dunja", cropId: "dunja", score: 60, zone: v2("aspect"), crop: {} }).riskLine).toMatch(/^Okrenutost prema suncu nije idealna/);
  });
  it("frost watch line from the crop's bloom start, before that month only, not when frost is the limit", () => {
    const crop: CropConfig = { frost: { start: [4, 15] } };
    const at = (month: number | undefined, limiting: string | null = "ph") => zoneAdvice({ cropLabel: "Jabuka", cropId: "jabuka", score: 70, zone: v2(limiting), crop, month }).watchLine;
    expect(at(3)).toBe("Od 15. aprila pazite na mraz.");
    for (const m of [4, 5, undefined]) expect(at(m)).toBeNull();
    expect(at(3, "frost")).toBeNull();
    expect(zoneAdvice({ cropLabel: "Maslina", cropId: "maslina", score: 70, zone: v2("ph"), crop: {}, month: 3 }).watchLine).toBeNull();
  });
  it("every string is clean", () => {
    for (const k of ["frost", "chill", "precip", "ph", "rock", "slope", "elevation", "aspect", "forest"]) {
      const a = zoneAdvice({ cropLabel: "Dunja", cropId: "dunja", score: 50, zone: v2(k), crop: {}, month: 5 });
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
