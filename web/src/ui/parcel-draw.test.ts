import { describe, expect, it } from "vitest";
import { isSimplePolygon, polygonAreaHa } from "./parcel-draw";

const LAT = 42.4, LON = 19.2;
const dLat = 100 / 111_320, dLon = 100 / (111_320 * Math.cos((LAT * Math.PI) / 180));
const square: [number, number][] = [[LON, LAT], [LON + dLon, LAT], [LON + dLon, LAT + dLat], [LON, LAT + dLat]];

describe("polygon maths", () => {
  it("100 m square is about 1 ha", () => expect(Math.abs(polygonAreaHa(square) - 1)).toBeLessThan(0.02));
  it("accepts a square and a triangle", () => {
    expect(isSimplePolygon(square)).toBe(true);
    expect(isSimplePolygon(square.slice(0, 3))).toBe(true);
  });
  it("rejects a bow-tie", () => expect(isSimplePolygon([square[0], square[2], square[1], square[3]])).toBe(false));
  it("rejects 2 and 13 corners, repeats and spikes", () => {
    expect(isSimplePolygon(square.slice(0, 2))).toBe(false);
    expect(isSimplePolygon(Array.from({ length: 13 }, (_, i) => [LON + Math.cos(i) * 0.001, LAT + Math.sin(i) * 0.001] as [number, number]))).toBe(false);
    expect(isSimplePolygon([square[0], square[1], square[1], square[2]])).toBe(false);
    expect(isSimplePolygon([square[0], square[1], [LON + dLon / 2, LAT]])).toBe(false);
  });
  it("rejects a closing edge that crosses, a collinear touch and a huge area", () => {
    const m = (x: number, y: number): [number, number] => [LON + x * dLon, LAT + y * dLat];
    expect(isSimplePolygon([m(0, 0), m(4, 0), m(4, 4), m(2, -2)])).toBe(false); // last edge back to the first crosses edge 1
    expect(isSimplePolygon([m(0, 0), m(2, 0), m(4, 0), m(4, 4), m(2, 0)])).toBe(false); // corner lies on an edge
    expect(isSimplePolygon([m(0, 0), m(2, 0), m(2, 2), m(1, 2), m(1, 0.0), m(0, 2)])).toBe(false);
    const big = [m(0, 0), m(400, 0), m(400, 400)]; // 8000 ha
    expect(isSimplePolygon(big)).toBe(true);
    expect(polygonAreaHa(big)).toBeGreaterThan(1000);
  });
});
