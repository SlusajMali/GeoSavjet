import { describe, expect, it } from "vitest";
import type { BusinessType, Place } from "../analysis/location";
import { explainPlace } from "./location";

const huff: BusinessType = { label: "Apoteka", model: "huff", beta: 2, reach_m: 1600, competitors: { pharmacy: 1 }, rules: [], demand: { residents: 1 }, info_categories: ["clinic"] };
const reach: BusinessType = { label: "Dostavna baza", model: "reach", minutes: [15, 30], competitors: { courier: 1 }, rules: [] };
const cover: BusinessType = { label: "Škola", model: "coverage", cover_m: 4000, competitors: { primary_school: 1 }, rules: [] };

function place(over: Partial<Place["breakdown"]> = {}, confidence: Place["confidence"] = "srednja", value = 2300): Place {
  return {
    id: "x", muni: 0, excluded: [], value, ratio: value / 1900, score: 61, lat: 42.4, lon: 19.2, confidence,
    breakdown: {
      model: "huff", verdict: "iznad", ratio: value / 1900, benchmark: 1900, residents: 6984,
      components: [{ key: "residents", label: "Stanovnici", data: "procjena, usklađena s popisom 2023", weight: 1, value: 6984 }],
      competitors: { count: 3, nearestM: 420, names: ["Apoteka A"], withinM: 1600 },
      facts: { land: 1, slope: 2, driveM: 10, mainM: 150, schoolM: 900, openHa: 2, buildings: 40, reach15: null, reach30: null, kidsInCover: null },
      info: [{ category: "clinic", count: 2, withinM: 300 }],
      reachM: 1600, mappedPer1000: 8,
      ...over,
    },
  };
}

describe("explainPlace", () => {
  it("states the measured customers against the Montenegrin median, with the rank letter", () => {
    const e = explainPlace(place(), "apoteka", huff, "Nikšić", 1);
    expect(e.headline).toBe("Apoteka, Nikšić: mjesto A, 61 od 100");
    expect(e.lead).toContain("Oko 2.300");
    expect(e.lead).toContain("iznad prosjeka");
    expect(e.lead).toContain("1.900");
  });

  it("labels the population as an estimate matched to the census, and counted places as real data", () => {
    const e = explainPlace(place(), "apoteka", huff, "Nikšić", 1);
    const pop = e.lines.find((l) => l.text.includes("Stanovnici"))!;
    expect(pop.label).toBe("procjena");
    expect(pop.text).toContain("popisom 2023");
    expect(e.lines.find((l) => l.text.includes("Postojeće"))!.label).toBe("stvarni podaci");
    expect(e.lines.some((l) => l.text.includes("vazdušna udaljenost, ne po putu"))).toBe(true);
    expect(e.lines.some((l) => l.text.includes("Ambulante"))).toBe(true);
  });

  it("a cell that is not in the top three gets a plain headline", () => {
    expect(explainPlace(place(), "apoteka", huff, "Bar", null).headline).toBe("Apoteka, Bar: izabrana ćelija, 61 od 100");
  });

  it("delivery speaks of drive time on the road network, not straight lines", () => {
    const p = place({ model: "reach", reachM: null, facts: { ...place().breakdown.facts, reach15: { pop: 48000, shop: 320, food: 140 }, reach30: { pop: 150000, shop: 900, food: 500 } } });
    const e = explainPlace(p, "dostavna_baza", reach, "Podgorica", 1);
    expect(e.lead).toContain("15 minuta vožnje");
    expect(e.lines.some((l) => l.text.includes("po putu"))).toBe(true);
  });

  it("school counts children without a school within 4 km", () => {
    const p = place({ model: "coverage", reachM: 4000, facts: { ...place().breakdown.facts, kidsInCover: 500 } }, "srednja", 140);
    const e = explainPlace(p, "skola", cover, "Plav", 1);
    expect(e.lead).toContain("140 djece");
    expect(e.lead).toContain("4 km");
  });

  it("low OSM density lowers the confidence, and the pharmacy rule note is among the things we cannot see", () => {
    const e = explainPlace(place({}, "niska"), "apoteka", huff, "Danilovgrad", 2);
    expect(e.confidence).toContain("niska");
    expect(e.cannotSee.join(" ")).toContain("Ministarstva zdravlja");
  });
});
