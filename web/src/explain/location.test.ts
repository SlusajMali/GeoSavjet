import { describe, expect, it } from "vitest";
import type { BusinessType, Place } from "../analysis/location";
import { explainPlace } from "./location";

const type: BusinessType = { label: "Kafić", radius_m: 500, lambda: 0.6, pop: 1, attractors: {}, competitors: { cafe: 1 } };
function place(over: Partial<Place["breakdown"]> = {}, confidence: Place["confidence"] = "srednja"): Place {
  return {
    id: "x", muni: 0, demand: 1, competition: 0.2, demandRaw: 1, competitionRaw: 1, score: 58, lat: 42.4, lon: 19.2, confidence,
    breakdown: {
      peopleInCatchment: 6984, attractors: [{ category: "university", count: 2, names: ["Univerzitet Crne Gore"] }],
      competitors: { count: 3, names: ["Kafe A"], nearestM: 420 }, demand: 1, competition: 0.2, lambda: 0.6, radius_m: 500, mappedPer1000: 8, ...over,
    },
  };
}

describe("explainPlace", () => {
  it("states the score as a procjena and always says distances are straight-line", () => {
    const e = explainPlace(place(), "kafic", type, "Podgorica", 1);
    expect(e.headline).toBe("Kafić, Podgorica: mjesto 1, ocjena 58 od 100 (procjena)");
    expect(e.lines[0].text).toContain("vazdušna udaljenost, ne po putu");
    expect(e.lines[0].text).toContain("6.980");
    expect(e.lines.find((l) => l.text.includes("Najbliži"))!.text).toContain("vazdušna udaljenost, ne po putu");
  });
  it("labels counted facts as stvarni podaci", () => {
    const e = explainPlace(place(), "kafic", type, "Podgorica", 1);
    expect(e.lines.filter((l) => l.label === "stvarni podaci").length).toBeGreaterThanOrEqual(2);
  });
  it("says so when no competitor is mapped and when confidence is low", () => {
    const e = explainPlace(place({ competitors: { count: 0, names: [], nearestM: null } }, "niska"), "kafic", type, "Danilovgrad", 2);
    expect(e.lines.some((l) => l.text.includes("nema upisanih konkurenata"))).toBe(true);
    expect(e.confidence).toContain("niska");
  });
  it("adds type-specific things the map cannot see", () => {
    expect(explainPlace(place(), "skola", type, "Bar", 1).cannotSee.join(" ")).toContain("Broj djece");
    expect(explainPlace(place(), "dostavna_baza", type, "Bar", 1).cannotSee.join(" ")).toContain("vazdušne");
  });
});
