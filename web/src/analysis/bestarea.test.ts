import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { bestAreaTip, bestByCrop } from "./bestarea";

describe("bestByCrop", () => {
  it("picks the municipality with the largest suitable area per crop", () => {
    const b = bestByCrop([
      { crop: "jabuka", municipality: "berane", good_area_ha: 4717 },
      { crop: "jabuka", municipality: "niksic", good_area_ha: 34919.564 },
      { crop: "jabuka", municipality: "plav", good_area_ha: 900 },
      { crop: "maslina", municipality: "bar", good_area_ha: 5000 },
      { crop: "maslina", municipality: "berane", good_area_ha: 0 },
    ]);
    expect(b.jabuka).toEqual({ crop: "jabuka", municipality: "niksic", good_area_ha: 34919.56 });
    expect(b.maslina.municipality).toBe("bar");
  });

  it("leaves out crops with no suitable area and treats null as 0", () => {
    const b = bestByCrop([
      { crop: "breskva", municipality: "zabljak", good_area_ha: 0 },
      { crop: "breskva", municipality: "pluzine", good_area_ha: null },
      { crop: "dunja", municipality: "kotor", good_area_ha: undefined },
    ]);
    expect(b).toEqual({});
  });

  it("is independent of row order and breaks ties by slug", () => {
    const rows = [
      { crop: "sljiva", municipality: "plav", good_area_ha: 10 },
      { crop: "sljiva", municipality: "andrijevica", good_area_ha: 10 },
    ];
    expect(bestByCrop(rows).sljiva.municipality).toBe("andrijevica");
    expect(bestByCrop([...rows].reverse()).sljiva.municipality).toBe("andrijevica");
  });

  it("respects a minimum area", () => {
    expect(bestByCrop([{ crop: "kruska", municipality: "tivat", good_area_ha: 3 }], 5)).toEqual({});
  });
});

describe("bestAreaTip", () => {
  it("names the municipality and says it is an estimate", () => {
    expect(bestAreaTip("jabuka", { crop: "jabuka", municipality: "berane", good_area_ha: 1 }, "Berane")).toBe(
      "Za jabuku najviše pogodne površine ima Berane (procjena).",
    );
    expect(bestAreaTip("vinova_loza", { crop: "vinova_loza", municipality: "podgorica", good_area_ha: 1 }, "Podgorica")).toContain("Za vinovu lozu");
  });
  it("says so honestly when nothing was found", () => {
    expect(bestAreaTip("breskva", undefined, undefined)).toContain("ne nalazi");
  });
});

describe("shipped best.json", () => {
  it("lists a municipality for every crop in the index, with a display name", () => {
    const dir = fileURLToPath(new URL("../../public/data/suitability/", import.meta.url));
    const index = JSON.parse(readFileSync(dir + "index.json", "utf-8")) as { crops: { id: string }[]; municipalities: { slug: string }[] };
    const best = JSON.parse(readFileSync(dir + "best.json", "utf-8")) as { best: Record<string, { municipality: string; name: string; good_area_ha: number }> };
    const slugs = new Set(index.municipalities.map((m) => m.slug));
    for (const c of index.crops) {
      const b = best.best[c.id];
      expect(b, c.id).toBeDefined();
      expect(slugs.has(b.municipality)).toBe(true);
      expect(b.name.length).toBeGreaterThan(0);
      expect(b.good_area_ha).toBeGreaterThan(0);
    }
  });
});
