import { describe, expect, it } from "vitest";
import { cellsText, competitorsText, excludedText, medianText, noGoodText, numText, valueText } from "./location-tool";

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
  it("names the unit of each model and rounds to tens", () => {
    expect(valueText("huff", 2345)).toBe("oko 2.350 kupaca");
    expect(valueText("reach", 1234, 30)).toBe("1.234 adrese za dostavu do 30 min vožnje");
    expect(valueText("reach", 65, 15)).toBe("65 adresa za dostavu do 15 min vožnje");
    expect(valueText("coverage", 1)).toBe("1 dijete bez škole u blizini");
    expect(valueText("coverage", 140)).toBe("140 djece bez škole u blizini");
  });
});

describe("medianText", () => {
  it("keeps a percentage below 200 %", () => {
    expect(medianText(0.42)).toBe("42 % medijane");
    expect(medianText(1.994)).toBe("199 % medijane");
  });
  it("from 200 % says how many times more, one decimal up to 9,9", () => {
    expect(medianText(1.996)).toBe("oko 2 puta više od medijane");
    expect(medianText(2)).toBe("oko 2 puta više od medijane");
    expect(medianText(2.5)).toBe("oko 2,5 puta više od medijane");
    expect(medianText(9.94)).toBe("oko 9,9 puta više od medijane");
  });
  it("whole numbers from 10 up", () => {
    expect(medianText(9.96)).toBe("oko 10 puta više od medijane");
    expect(medianText(20.02)).toBe("oko 20 puta više od medijane");
    expect(medianText(123.4)).toBe("oko 123 puta više od medijane");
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
  it("says plainly that no place reaches the Montenegrin median, with the numbers", () => {
    const t = noGoodText("Apoteka", "huff", "Šavnik", 310, 1900);
    expect(t).toContain("Šavnik");
    expect(t).toContain("nijedno mjesto");
    expect(t).toContain("1.900");
    expect(noGoodText("Apoteka", "huff", "Šavnik", null, 1900)).toContain("nijedno mjesto ne prolazi");
  });
  it("never puts the type name in the nominative after a preposition or verb (no 'za apoteka', 'preporučujemo škola')", () => {
    for (const label of ["Apoteka", "Škola", "Dostavna baza"]) {
      for (const best of [null, 10]) {
        const t = noGoodText(label, "huff", "Plužine", best, 300);
        expect(t).not.toContain(`za ${label.toLowerCase()}`);
        expect(t).not.toContain(`preporučujemo ${label.toLowerCase()}`);
      }
    }
  });
});
