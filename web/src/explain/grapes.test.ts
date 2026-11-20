import { describe, expect, it } from "vitest";
import { GRAPE_GROUPS, grapeText } from "./grapes";

describe("grape varieties", () => {
  it("has a white and a dark group, each with varieties that name a site and a source", () => {
    expect(GRAPE_GROUPS.map((g) => g.title)).toEqual(["Bijele sorte", "Crne sorte"]);
    for (const g of GRAPE_GROUPS) {
      expect(g.grapes.length).toBeGreaterThan(0);
      for (const v of g.grapes) expect(v.where && v.source && v.url).toBeTruthy();
    }
  });

  it("prints no per-value label and never a missing value", () => {
    const krstac = GRAPE_GROUPS[0].grapes.find((v) => v.name === "Krstač")!;
    expect(grapeText(krstac)).toContain("Površina: 85,34 ha");
    const merlot = GRAPE_GROUPS[1].grapes.find((v) => v.name === "Merlot")!;
    expect(grapeText(merlot)).not.toMatch(/Površina|Zrenje|nema izvora/);
    expect(grapeText(krstac)).not.toMatch(/stvarni podatak|godina nije/);
  });
});
