import { describe, expect, it } from "vitest";
import { NO_CLEAR_SCENE, ZONE_LABEL, ZONE_STATES } from "./cropstatus";

describe("cropstatus text", () => {
  it("names the three zone classes and has a plain no-scene line", () => {
    expect(ZONE_LABEL).toEqual(["", "slabije od prosjeka parcele", "kao prosjek", "jače od prosjeka parcele"]);
    expect(NO_CLEAR_SCENE.length).toBeGreaterThan(10);
  });
  it("never names products, doses or fertiliser, and has no em dash", () => {
    const all = [...Object.values(ZONE_STATES).flatMap((x) => [x.title, x.body]), NO_CLEAR_SCENE, ...ZONE_LABEL].join(" ");
    expect(all).not.toMatch(/đubriv|doz|preparat|\u2014/i);
  });
});
