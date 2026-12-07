import { describe, expect, it } from "vitest";
import { SOURCES, type PanelId } from "./sources";
import { CANNOT_SEE } from "./templates";

const IDS: PanelId[] = ["agri-popup", "agri-v2", "mp-danas", "mp-dnevnik", "mp-7dana", "mp-sezona", "solarni", "voda", "poslovna", "obavjestenja"];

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
  it("agri popup keeps the six old cannot-see lines", () => {
    expect(SOURCES["agri-popup"].cannotSee).toEqual(CANNOT_SEE);
    expect(CANNOT_SEE).toHaveLength(6);
  });
  it("credits Open-Meteo and Copernicus", () => {
    const c = SOURCES["agri-popup"].credits.map((x) => x.text).join(" ");
    expect(c).toContain("Open-Meteo");
    expect(c).toContain("Copernicus");
    expect(c).toContain("Climate Change Service");
    expect(c).toContain("SoilGrids");
    expect(c).not.toContain("Sentinel-2");
  });
});
