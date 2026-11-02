import { describe, expect, it } from "vitest";
import { google, rulesOf, SOURCES } from "./api";

describe("api adapters", () => {
  it("keeps only wanted categories in the Overpass rules", () => {
    const cats = { cafe: { amenity: ["cafe"] }, school: { amenity: ["school"] } };
    expect(Object.keys(rulesOf(cats, ["cafe", "nope"]))).toEqual(["cafe"]);
  });
  it("Google adapter without a proxy says the key is not set", async () => {
    const r = await google.search("kafe");
    expect(r.ok).toBe(false);
    if (!r.ok) { expect(r.reason).toBe("ključ nije podešen"); expect(r.source).toBe(SOURCES.google); }
  });
});
