import { describe, expect, it } from "vitest";
import type { BusinessType, Place } from "../analysis/location";
import { confidenceText, explainPlace, perPlaceText, typicalText } from "./location";

const apoteka: BusinessType = { label: "Apoteka", model: "e2sfca", reach_m: 1600, min_demand: 200, competitors: { pharmacy: 1 }, official: "pharmacy", rules: [], info_categories: ["clinic"] };
const skola: BusinessType = { label: "Škola", model: "e2sfca", reach_m: 4000, demand: "kids", min_demand: 30, competitors: { primary_school: 1 }, official: "primary_school", rules: [] };
const kafic: BusinessType = { label: "Kafić", model: "density", reach_m: 800, min_demand: 200, competitors: { cafe: 1 }, rules: [] };

function place(over: Partial<Place> = {}): Place {
  return {
    id: "x", muni: 0, excluded: [], value: 900, score: 96, perPlace: 2134, people: 6984, places: 3, lat: 42.4, lon: 19.2, confidence: "srednja", share: 0.93,
    breakdown: {
      model: "e2sfca", band: "top", reachM: 1600, demand: "pop",
      competitors: { count: 3, nearestM: 420, names: ["Apoteka A"], withinM: 1600, official: true },
      facts: { land: 1, slope: 2, driveM: 10, mainM: 150, schoolM: 900, openHa: 2, buildings: 40 },
      info: [{ category: "clinic", count: 2, withinM: 300 }],
    },
    ...over,
  };
}

describe("explainPlace", () => {
  it("one message: people per place here and what is typical in the opština, with the band and the letter", () => {
    const e = explainPlace(place(), "apoteka", apoteka, "Nikšić", 1, 1500);
    expect(e.headline).toBe("Apoteka, Nikšić: mjesto A, među 10 % najboljih mjesta u opštini");
    expect(e.lead).toBe("Ovdje na jednu apoteku dolazi oko 2.130 stanovnika. U opštini Nikšić je tipično oko 1.500 stanovnika.");
    expect(e.headline).not.toMatch(/od 100|medijan/);
  });

  it("labels every line and keeps clinics as information only", () => {
    const e = explainPlace(place(), "apoteka", apoteka, "Nikšić", null);
    expect(e.headline).toContain("izabrana ćelija");
    expect(e.lines.every((l) => l.label === "stvarni podaci" || l.label === "procjena")).toBe(true);
    expect(e.lines.find((l) => l.text.startsWith("Ambulante"))?.info).toBe(true);
    expect(e.lines.some((l) => l.text.includes("3 apoteke") && l.text.includes("vazdušna udaljenost"))).toBe(true);
  });

  it("škola talks about children, never about profit", () => {
    const e = explainPlace(place({ perPlace: 310, people: 900, breakdown: { ...place().breakdown, demand: "kids", reachM: 4000 } }), "skola", skola, "Plav", 2, 250);
    expect(e.lead).toContain("na jednu osnovnu školu dolazi oko 310 djece od 6 do 14 godina");
    expect(e.lines.some((l) => l.text.includes("Slobodnog ravnog zemljišta"))).toBe(true);
  });

  it("no em dashes and no money claims in any text", () => {
    const all = [explainPlace(place(), "apoteka", apoteka, "Bar", 1, 900), explainPlace(place({ confidence: "niska", share: null }), "kafic", kafic, "Bar", 1, 300)];
    for (const e of all) {
      const text = [e.headline, e.lead, e.confidence, ...e.lines.map((l) => l.text)].join(" ");
      expect(text).not.toContain("—");
      expect(text).not.toMatch(/zaradićete|isplati|profit|kupaca/i);
    }
  });
});

describe("one sentence per type", () => {
  it("says plainly when no place is in reach", () => {
    expect(perPlaceText(apoteka, null, 840)).toBe("U krugu od 1,6 km nema nijedne apoteke, a živi oko 840 stanovnika.");
    expect(perPlaceText(kafic, 450, 900)).toBe("Ovdje na jedan kafić ili bar dolazi oko 450 stanovnika.");
    expect(typicalText(kafic, null, "Šavnik")).toContain("nema kafića ni bara");
  });
});

describe("confidenceText", () => {
  it("names the share of the official list, and says when the ranking is off", () => {
    expect(confidenceText(apoteka, "srednja", 0.929)).toContain("oko 93 % službenog spiska Montefarma");
    expect(confidenceText(skola, "iskljuceno", 0)).toMatch(/^Rangiranje je isključeno: .*0 % spiska osnovnih škola/);
    expect(confidenceText(kafic, "niska", null)).toContain("ne postoji službeni spisak");
    expect(confidenceText(kafic, "niska", null)).toContain("demo");
  });

  it("says when the share is national, and that the pharmacy check covers Montefarm only", () => {
    const local = confidenceText(apoteka, "niska", 0.6);
    expect(local).toContain("ovdje ima samo oko 60 %");
    expect(local).toContain("samo državne apoteke (Montefarm)");
    const national = confidenceText(apoteka, "niska", 0.6, true);
    expect(national).toContain("u cijeloj Crnoj Gori");
    expect(national).not.toContain("ovdje");
    expect(confidenceText(skola, "srednja", 0.9)).not.toContain("Montefarm");
  });

  it("labels counts that include the official list", () => {
    expect(explainPlace(place(), "apoteka", apoteka, "Bar", 1).lines.some((l) => l.text.includes("OpenStreetMap i službeni spisak"))).toBe(true);
  });
});
