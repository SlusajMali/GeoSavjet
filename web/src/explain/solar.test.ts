import { describe, expect, it } from "vitest";
import type { SolarSite } from "../analysis/solar";
import { explainModelAccuracy, explainRoofYield, explainSite } from "./solar";

function site(over: Partial<SolarSite> = {}): SolarSite {
  return {
    id: "x", muni: 0, lat: 42.4, lon: 19.2, score: 74, kwhPerKwp: 1385, kwhRange: [1247, 1524], mwhPerHa: 831, eligibleHa: 32,
    slopeDeg: 3.4, aspectDeg: 190, shares: { bare: 0.1, grass: 0.8, shrub: 0.05, crop: 0.05 }, dominantCover: "grass",
    roadM: 240, gridM: 1840, settlementM: 910, settlementName: "Zeta", shadeLossPct: 1.8, elevM: 60,
    factors: { yield: 0.8, terrain: 0.9, landcover: 1, road: 0.95, grid: 0.7, settlement: 0.9, size: 1 },
    confidence: "srednja", lowReasons: [], ...over,
  };
}

describe("explainSite", () => {
  it("states the score and the yield as procjena, with the range", () => {
    const e = explainSite(site(), "Podgorica", 1);
    expect(e.headline).toBe("Solarna elektrana, Podgorica: mjesto 1, ocjena 74 od 100 (procjena)");
    const y = e.lines[0];
    expect(y.label).toBe("procjena");
    expect(y.text).toContain("1.385 kWh");
    expect(y.text).toContain("1.247 do 1.524");
    expect(y.text).toContain("831 MWh");
  });
  it("labels measured or counted facts as stvarni podaci and every distance as straight-line", () => {
    const e = explainSite(site(), "Podgorica", 2);
    expect(e.lines.filter((l) => l.label === "stvarni podaci").length).toBeGreaterThanOrEqual(5);
    const dist = e.lines.filter((l) => l.text.includes("Najbliž"));
    expect(dist).toHaveLength(3);
    for (const l of dist) expect(l.text).toContain("vazdušna udaljenost, ne po putu");
    expect(e.lines.find((l) => l.text.includes("Najbliže naselje"))!.text).toContain("(Zeta)");
  });
  it("formats distances and numbers the Bosnian way", () => {
    const e = explainSite(site(), "Bar", 1);
    expect(e.lines.find((l) => l.text.includes("put:"))!.text).toContain("240 m");
    expect(e.lines.find((l) => l.text.includes("dalekovod"))!.text).toContain("1,8 km");
    expect(e.lines.find((l) => l.text.includes("Nagib"))!.text).toContain("3,4°");
    expect(e.lines.find((l) => l.text.includes("Nagib"))!.text).toContain("jug");
  });
  it("says 'manje od 100 m' instead of 0 m for cells next to a road", () => {
    const e = explainSite(site({ roadM: 0 }), "Bar", 1);
    expect(e.lines.find((l) => l.text.includes("put:"))!.text).toContain("manje od 100 m");
    expect(e.lines.find((l) => l.text.includes("put:"))!.text).not.toContain("oko manje");
  });
  it("always lists what the model cannot see", () => {
    const text = explainSite(site(), "Bar", 1).cannotSee.join(" ");
    for (const w of ["zgradama", "mrežu", "Vlasništvo", "Dozvole", "Snijeg"]) expect(text).toContain(w);
  });
  it("explains low confidence with the reasons, and srednja without claiming certainty", () => {
    const low = explainSite(site({ confidence: "niska", lowReasons: ["shade", "slope"] }), "Žabljak", 3);
    expect(low.confidence).toContain("niska");
    expect(low.confidence).toContain("zasjenjuje");
    expect(low.confidence).toContain("strm");
    const mid = explainSite(site(), "Bar", 1);
    expect(mid.confidence).toContain("srednja");
    expect(mid.confidence).toContain("nemamo stvarna mjerenja");
    expect(mid.confidence).not.toContain("visoka");
  });
  it("warns that farmland and shrub have other uses or need clearing", () => {
    expect(explainSite(site({ dominantCover: "crop" }), "Bar", 1).lines[1].text).toContain("drugu namjenu");
    expect(explainSite(site({ dominantCover: "shrub" }), "Bar", 1).lines[1].text).toContain("čišćenje");
  });
  it("uses no emoji and no Cyrillic", () => {
    const e = explainSite(site(), "Bar", 1);
    const all = [e.headline, e.confidence, ...e.lines.map((l) => l.text), ...e.cannotSee].join(" ");
    expect(all).not.toMatch(/\p{Extended_Pictographic}/u);
    expect(all).not.toMatch(/[Ѐ-ӿ]/);
  });
});

describe("explainModelAccuracy", () => {
  it("quotes the published PVGIS check honestly, including that PVGIS is not a measurement", () => {
    const t = explainModelAccuracy({ n: 10, mae_kwh_pct: 3.7, max_abs_err_kwh_pct: 7.6, mean_err_kwh_pct: 1.8 });
    expect(t).toContain("10 poznatih mjesta");
    expect(t).toContain("3,7 %");
    expect(t).toContain("7,6 %");
    expect(t).toContain("više");
    expect(t).toContain("ne na mjerenjima");
    expect(t).toContain("procjena");
  });
  it("says 'manje' when the model is low on average", () => {
    expect(explainModelAccuracy({ n: 10, mae_kwh_pct: 2, max_abs_err_kwh_pct: 4, mean_err_kwh_pct: -1.2 })).toContain("manje za 1,2 %");
  });
});

describe("explainRoofYield", () => {
  it("gives the rooftop number as a procjena with a range and a roof-visit warning", () => {
    const t = explainRoofYield(1300, 10);
    expect(t).toContain("1.300 kWh");
    expect(t).toContain("1.170 do 1.430");
    expect(t).toContain("procjena");
    expect(t).toContain("zgrade i drveće");
  });
});
