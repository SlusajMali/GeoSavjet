import { describe, expect, it } from "vitest";
import { geometryBounds } from "./bounds";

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
