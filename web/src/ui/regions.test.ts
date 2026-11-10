import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { regionOf } from "./regions";

const index = JSON.parse(readFileSync(new URL("../../public/data/suitability/index.json", import.meta.url), "utf8")) as {
  municipalities: { slug: string }[];
};

describe("regionOf", () => {
  it("puts the 25 municipalities into 6 coast, 6 centre (with Tuzi and Zeta) and 13 north", () => {
    const counts = { primorski: 0, sredisnji: 0, sjeverni: 0 };
    for (const m of index.municipalities) counts[regionOf(m.slug)]++;
    expect(index.municipalities).toHaveLength(25);
    expect(counts).toEqual({ primorski: 6, sredisnji: 6, sjeverni: 13 });
  });
  it("knows the three photo towns", () => {
    expect(regionOf("podgorica")).toBe("sredisnji");
    expect(regionOf("budva")).toBe("primorski");
    expect(regionOf("kolasin")).toBe("sjeverni");
  });
});
