// Task B9b: the rules the result page adds on top of the v2 texts (owner, 2026-12-07).
import { describe, expect, it } from "vitest";
import type { Criterion, Zone } from "../data/suitability";
import { cellText, classAreaLine, confidenceTextV2, excludedWhy, limitShown, ratingClass, municipalityClassLine } from "./classes";
import { limitLine } from "./resultadvice";
import { topPlaceTexts } from "./topzones";

const CRITERIA: Criterion[] = [
  { code: 11, id: "slope", label_bs: "nagib terena" },
  { code: 2, id: "abs_min", label_bs: "najjači zimski mraz" },
];
const BAD = /—|undefined|NaN|zrak|S1|S2|S3/;
const zone = (cls: "S1" | "S2", limiting: string | null, rating_means: Record<string, number | null>) =>
  ({ class: cls, limiting, rating_means, values: {} }) as unknown as Zone;

describe("limit line rule (owner rule 4)", () => {
  it("hides the limit in a vrlo pogodno zone when that factor's rating mean is 85 or more", () => {
    expect(limitShown(zone("S1", "slope", { slope: 94 }))).toBe(false);
    expect(limitShown(zone("S1", "slope", { slope: 85 }))).toBe(false);
    expect(limitShown(zone("S1", "slope", { slope: 84.9 }))).toBe(true);
  });
  it("keeps it in a zone pogodno uz ograničenja, whatever the rating", () => {
    expect(limitShown(zone("S2", "slope", { slope: 94 }))).toBe(true);
  });
  it("keeps it when the factor has no rating mean (forest)", () => {
    expect(limitShown(zone("S1", "forest", { slope: 99 }))).toBe(true);
  });
  it("applies to the zone card, the advice panel and the top list", () => {
    expect(limitLine(zone("S1", "slope", { slope: 94 }), {}, CRITERIA)).toBeNull();
    expect(limitLine(zone("S1", "slope", { slope: 70 }), {}, CRITERIA)).toBe("Najviše ograničava: nagib terena.");
    const base = { areaM2: 90_000, meanScore: 90, factors: null, confidence: "visoka" as const };
    const [a, b] = topPlaceTexts([
      { ...base, cls: "S1", limiting: "slope", ratings: { slope: 94 } },
      { ...base, meanScore: 70, cls: "S2", limiting: "abs_min", ratings: { abs_min: 70 } },
    ], CRITERIA);
    expect(a.why).not.toContain("Najviše ograničava");
    expect(b.why).toContain("Najviše ograničava: najjači zimski mraz.");
  });
});

describe("excluded crop (owner rule 3)", () => {
  it("has one plain sentence on why for every excluded crop, from the research", () => {
    expect(excludedWhy("tresnja")).toMatch(/visoravni/);
    expect(excludedWhy("mandarina")).toMatch(/minus 10/);
    expect(excludedWhy("vinova_loza")).toBeNull();
    for (const id of ["tresnja", "mandarina"]) expect(excludedWhy(id)).not.toMatch(BAD);
  });
  it("puts the sentence under the excluded line in the point card", () => {
    const t = cellText({ cropLabel: "Trešnja", score: 0, cls: 4, limiting: 0, reason: 0, label: 0, excluded: true, why: excludedWhy("tresnja") }, CRITERIA);
    expect(t.title).toBe("Trešnja: isključeno za ovu kulturu.");
    expect(t.text).toBe(excludedWhy("tresnja"));
  });
});

describe("class words and numbers", () => {
  it("rating class on the FAO rating edges 85, 60, 40", () => {
    expect([100, 85, 84, 60, 59, 40, 39].map(ratingClass)).toEqual([1, 1, 2, 2, 3, 3, 4]);
  });
  it("headline of the panel in hectares, words only", () => {
    expect(classAreaLine({ s1_area_ha: 12935, s2_area_ha: 3474 })).toBe("Vrlo pogodno je 12.935 ha opštine, a još 3.474 ha je pogodno uz ograničenja.");
    expect(classAreaLine({ s1_area_ha: 0, s2_area_ha: 261 })).toBe("Vrlo pogodnih područja ovdje nema. Pogodno uz ograničenja je 261 ha.");
    expect(classAreaLine({ s1_area_ha: 40.4, s2_area_ha: 0 })).toBe("Vrlo pogodno je 40 ha opštine.");
    expect(classAreaLine({ s1_area_ha: 0.4, s2_area_ha: 0 })).toBe("Vrlo pogodno je manje od 1 ha opštine.");
  });
  it("municipality line under the zone breakdown", () => {
    expect(municipalityClassLine("Podgorica", { s1_area_ha: 12935, s2_area_ha: 3474, s3_area_ha: 8519 }))
      .toBe("U opštini Podgorica: vrlo pogodno 12.935 ha, pogodno uz ograničenja 3.474 ha, manje pogodno 8.519 ha.");
  });
  it("confidence in v2 words: size and missing data, no satellite revisits", () => {
    expect(confidenceTextV2("visoka")).toBe("Pouzdanost: visoka. Područje je veliko, a nijedan podatak za njega ne nedostaje.");
    for (const l of ["visoka", "srednja", "niska"] as const) {
      expect(confidenceTextV2(l)).not.toMatch(/snim|satelit/);
      expect(confidenceTextV2(l)).not.toMatch(BAD);
    }
  });
});
