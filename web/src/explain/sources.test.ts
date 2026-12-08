import { describe, expect, it } from "vitest";
import { SOURCES, type PanelId } from "./sources";

const IDS: PanelId[] = ["agri-v2", "mp-danas", "mp-dnevnik", "mp-7dana", "mp-sezona", "solarni", "voda", "poslovna", "obavjestenja"];

describe("SOURCES", () => {
  it("has every panel with non-empty parts", () => {
    expect(Object.keys(SOURCES).sort()).toEqual([...IDS].sort());
    for (const id of IDS) {
      expect(SOURCES[id].sources.length).toBeGreaterThan(0);
      expect(SOURCES[id].confidence).not.toBe("");
      expect(SOURCES[id].cannotSee.length).toBeGreaterThan(0);
    }
  });
  it("has no em dash anywhere", () => {
    expect(JSON.stringify(SOURCES)).not.toContain("\u2014");
  });
  it("credits Open-Meteo and Copernicus", () => {
    const c = SOURCES["agri-v2"].credits.map((x) => x.text).join(" ");
    expect(c).toContain("Open-Meteo");
    expect(c).toContain("Copernicus");
    expect(c).toContain("Climate Change Service");
    expect(c).toContain("SoilGrids");
    for (const s of ["CHELSA", "CORINE", "HWSD"]) expect(c).toContain(s);
  });
});
