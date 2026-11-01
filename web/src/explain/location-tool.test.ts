import { describe, expect, it } from "vitest";
import type { BusinessType, Place } from "../analysis/location";
import { cellsText, competitorsText, demandShares, explainCell, numText } from "./location-tool";

const type: BusinessType = { label: "Kafić", radius_m: 500, lambda: 0.6, pop: 1, attractors: { university: 300 }, competitors: { cafe: 1 } };
const place: Place = {
  id: "x", muni: 0, demand: 1, competition: 0.2, demandRaw: 1, competitionRaw: 1, score: 58, lat: 42.4, lon: 19.2, confidence: "srednja",
  breakdown: {
    peopleInCatchment: 700, attractors: [{ category: "university", count: 2, names: [] }],
    competitors: { count: 0, names: [], nearestM: null }, demand: 1, competition: 0.2, lambda: 0.6, radius_m: 500, mappedPer1000: 8,
  },
};

describe("explainCell", () => {
  it("keeps the rank headline for a top place and rewrites it for any other cell", () => {
    expect(explainCell(place, "kafic", type, "Bar", 2).headline).toContain("mjesto 2");
    expect(explainCell(place, "kafic", type, "Bar", null).headline).toBe("Kafić, Bar: izabrana ćelija, ocjena 58 od 100 (procjena)");
  });
});

describe("demandShares", () => {
  it("splits demand by factor, sorted, shares add up to 1", () => {
    const s = demandShares(place, type);
    expect(s.map((x) => x.label)).toEqual(["Stanovnici u krugu", "Fakulteti"]);
    expect(s[0].value).toBe(700);
    expect(s.reduce((a, b) => a + b.share, 0)).toBeCloseTo(1);
  });
  it("drops factors with zero weight", () => {
    expect(demandShares(place, { ...type, attractors: {} }).map((x) => x.label)).toEqual(["Stanovnici u krugu"]);
  });
});

describe("numText", () => {
  it("uses a decimal comma and dot thousands", () => {
    expect(numText(1234.5)).toBe("1.234,5");
    expect(numText(300, 0)).toBe("300");
    expect(numText(0.6, 2)).toBe("0,6");
  });
});

describe("plural", () => {
  it("picks the Bosnian form", () => {
    expect([1, 2, 4, 5, 11, 12, 21, 22, 25, 111].map((n) => competitorsText(n))).toEqual([
      "1 upisan konkurent", "2 upisana konkurenta", "4 upisana konkurenta", "5 upisanih konkurenata", "11 upisanih konkurenata",
      "12 upisanih konkurenata", "21 upisan konkurent", "22 upisana konkurenta", "25 upisanih konkurenata", "111 upisanih konkurenata",
    ]);
    expect(cellsText(3)).toBe("3 ćelije");
  });
});
