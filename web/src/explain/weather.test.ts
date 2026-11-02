import { describe, expect, it } from "vitest";
import { frostPhrase, outlookLines } from "./weather";

describe("weather lines", () => {
  it("says no frost when there is none", () => {
    expect(frostPhrase(0, 7)).toContain("ne očekuje");
  });
  it("builds the lines from an outlook", () => {
    const lines = outlookLines({
      source: "Open-Meteo", elevationM: 40, nowC: 11.2, soilC: 9.5, soilMoisture: 0.31,
      days: [{ date: "a", minC: -1.5, maxC: 15, rainMm: 3.2 }, { date: "b", minC: 4, maxC: 12, rainMm: 0 }], frostDays: 1,
    });
    expect(lines[0]).toBe("Sada 11 °C, tlo 9,5 °C, vlažnost tla 31 %.");
    expect(lines[1]).toContain("najniža \u22121,5 °C");
    expect(lines[2]).toContain("1 dan od narednih 2");
    expect(lines[3]).toContain("40 m");
  });
});
