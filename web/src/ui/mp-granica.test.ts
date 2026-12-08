import { describe, expect, it } from "vitest";
import { granicaText, mapAtTop } from "./mp-granica";

describe("granica strip", () => {
  it("granicaText: area with a decimal comma, squares the satellite sees", () => {
    expect(granicaText(12.3, 315)).toBe("12,3 ha unutar vaše granice. Satelit u njoj vidi 315 kvadrata od 20 x 20 m, pa savjet važi za cijelu parcelu, ne samo za jednu tačku.");
    expect(granicaText(0.04, 1)).toContain("vidi 1 kvadrat od 20 x 20 m");
  });
  it("mapAtTop: the map sits in the strip with no outline or while the outline is edited, else in Sezona", () => {
    expect(mapAtTop(false, false)).toBe(true);
    expect(mapAtTop(true, true)).toBe(true);
    expect(mapAtTop(false, true)).toBe(false);
  });
});
