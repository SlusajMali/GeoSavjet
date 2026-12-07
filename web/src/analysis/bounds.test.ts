import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { geometryBounds, inGeometry, neighbourSlugs } from "./bounds";

describe("geometryBounds", () => {
  it("returns west, south, east, north of a polygon", () => {
    const poly = { type: "Polygon" as const, coordinates: [[[19, 42], [20, 42], [20, 43], [19, 43], [19, 42]]] };
    expect(geometryBounds(poly)).toEqual([19, 42, 20, 43]);
  });

  it("covers every part of a multipolygon", () => {
    const multi = {
      type: "MultiPolygon" as const,
      coordinates: [
        [[[19, 42], [19.5, 42], [19.5, 42.5], [19, 42]]],
        [[[20, 43], [20.4, 43], [20.4, 43.2], [20, 43]]],
      ],
    };
    expect(geometryBounds(multi)).toEqual([19, 42, 20.4, 43.2]);
  });
});

describe("neighbourSlugs", () => {
  const b = JSON.parse(readFileSync(fileURLToPath(new URL("../../public/data/boundaries.json", import.meta.url)), "utf8"));
  it("lists the municipalities whose borders touch the chosen one, from the outlines", () => {
    const pg = neighbourSlugs(b, "podgorica");
    expect(pg).toEqual(expect.arrayContaining(["tuzi", "zeta", "danilovgrad", "cetinje", "kolasin"]));
    expect(pg).not.toContain("podgorica");
    expect(pg).not.toContain("ulcinj");
    expect(pg).not.toContain("pljevlja");
    expect(neighbourSlugs(b, "pljevlja")).toEqual(expect.arrayContaining(["zabljak", "bijelo_polje"]));
  });
  it("is symmetric", () => {
    for (const f of b.features) for (const n of neighbourSlugs(b, f.properties.slug)) expect(neighbourSlugs(b, n)).toContain(f.properties.slug);
  });
});

describe("inGeometry", () => {
  const square = (w: number, s: number, e: number, n: number) => [[w, s], [e, s], [e, n], [w, n], [w, s]];
  it("is true inside a polygon and false in its hole and outside", () => {
    const g = { type: "Polygon" as const, coordinates: [square(19, 42, 20, 43), square(19.4, 42.4, 19.6, 42.6)] };
    expect(inGeometry(g, 19.1, 42.1)).toBe(true);
    expect(inGeometry(g, 19.5, 42.5)).toBe(false);
    expect(inGeometry(g, 20.5, 42.5)).toBe(false);
  });
  it("finds the point in any part of a multipolygon", () => {
    const g = { type: "MultiPolygon" as const, coordinates: [[square(19, 42, 19.2, 42.2)], [square(19.5, 42.5, 19.7, 42.7)]] };
    expect(inGeometry(g, 19.6, 42.6)).toBe(true);
    expect(inGeometry(g, 19.3, 42.3)).toBe(false);
  });
});
