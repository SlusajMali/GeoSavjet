import { describe, expect, it } from "vitest";
import type { BusinessType } from "../analysis/location";
import { cellsText, competitorsText, excludedText, noGoodText, numText, valueText } from "./location-tool";

const apoteka: BusinessType = { label: "Apoteka", model: "e2sfca", reach_m: 1600, min_demand: 200, competitors: { pharmacy: 1 }, rules: [] };
const skola: BusinessType = { label: "Škola", model: "e2sfca", reach_m: 4000, demand: "kids", min_demand: 30, competitors: { primary_school: 1 }, rules: [] };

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

describe("valueText", () => {
  it("residents (children) per place with its unit, rounded to tens from 100", () => {
    expect(valueText(apoteka, 2345)).toBe("oko 2.350 stanovnika na jednu apoteku");
    expect(valueText(skola, 87.4)).toBe("oko 87 djece na jednu osnovnu školu");
    expect(valueText(apoteka, null)).toBe("nema nijedne apoteke u dosegu");
  });
});

describe("excludedText", () => {
  it("joins the reasons of the failed rules", () => {
    const rules = { land_half: { reason: "Više od pola šestougla je voda ili more.", any: [] }, slope_8: { reason: "Teren je strmiji od 8°.", any: [] } };
    expect(excludedText(["land_half", "slope_8"], rules)).toBe("Isključeno: više od pola šestougla je voda ili more. Teren je strmiji od 8°.");
    expect(excludedText(["pharmacy_min_distance"], rules, "Bliže od 400 m postojećoj apoteci.")).toBe("Isključeno: bliže od 400 m postojećoj apoteci.");
  });
});

describe("noGoodText", () => {
  it("says plainly why nothing is ranked", () => {
    expect(noGoodText("Apoteka", "Šavnik", null)).toContain("nijedno mjesto ne prolazi");
    const g = noGoodText("Škola", "Šavnik", "Rangiranje je isključeno: OpenStreetMap ovdje ima samo oko 0 %.");
    expect(g).toContain("Rangiranje je isključeno");
    expect(g).toContain("Šavnik");
  });
  it("never puts the type name in the nominative after a preposition or verb (no 'za apoteka', 'preporučujemo škola')", () => {
    for (const label of ["Apoteka", "Škola", "Pošta"]) {
      for (const gated of [null, "Rangiranje je isključeno."]) {
        const t = noGoodText(label, "Plužine", gated);
        expect(t).not.toContain(`za ${label.toLowerCase()}`);
        expect(t).not.toContain(`preporučujemo ${label.toLowerCase()}`);
      }
    }
  });
});
