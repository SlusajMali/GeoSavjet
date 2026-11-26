import { describe, expect, it } from "vitest";
import { INDEX_NOTE, NO_CLEAR_SCENE, TOO_SMALL, UNIFORM, ZONE_LABEL } from "./cropstatus";

describe("cropstatus text", () => {
  it("has the fixed state lines", () => {
    expect(UNIFORM).toBe("Parcela je ujednačena.");
    expect(TOO_SMALL).toBe("Parcela je premala za zone, prikazujemo samo prosjek.");
    expect(NO_CLEAR_SCENE.length).toBeGreaterThan(10);
  });
  it("explains each index and names the three zone classes", () => {
    expect(Object.keys(INDEX_NOTE).sort()).toEqual(["ndmi", "ndre", "ndvi"]);
    expect(ZONE_LABEL).toEqual(["", "slabije od prosjeka parcele", "kao prosjek", "jače od prosjeka parcele"]);
  });
  it("never names products, doses or fertiliser, and has no em dash", () => {
    const all = [...Object.values(INDEX_NOTE), UNIFORM, TOO_SMALL, NO_CLEAR_SCENE, ...ZONE_LABEL].join(" ");
    expect(all).not.toMatch(/đubriv|doz|preparat|—/i);
  });
});
