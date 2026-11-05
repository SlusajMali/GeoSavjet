import { describe, expect, it } from "vitest";
import { NODATA } from "../analysis/grid";
import { rampColor, scoresToRgba } from "./overlay";

const lightness = ([r, g, b]: number[]) => r + g + b;

describe("rampColor", () => {
  it("is invisible for no data and for weak scores", () => {
    expect(rampColor(NODATA)[3]).toBe(0);
    expect(rampColor(0)[3]).toBe(0);
    expect(rampColor(39)[3]).toBe(0);
    expect(rampColor(40)[3]).toBeGreaterThan(0);
    expect(rampColor(59)).toEqual(rampColor(40));
  });

  it("shows middling scores faintly and good scores clearly", () => {
    const mid = rampColor(45)[3];
    const good = rampColor(60)[3];
    expect(mid).toBeGreaterThan(0);
    expect(good).toBeGreaterThan(mid);
  });

  it("gets lighter as the score rises, so it still reads without colour", () => {
    expect(lightness(rampColor(80))).toBeGreaterThan(lightness(rampColor(60)));
    expect(lightness(rampColor(100))).toBeGreaterThan(lightness(rampColor(80)));
  });
});

describe("scoresToRgba", () => {
  const scores = Uint8Array.from([80, 80, 10, NODATA]);
  const labels = Int32Array.from([1, 2, 0, 0]);

  it("writes four bytes per cell", () => {
    expect(scoresToRgba(scores, labels, 0).length).toBe(16);
  });

  it("paints the selected zone differently from the other zones", () => {
    const plain = scoresToRgba(scores, labels, 0);
    const picked = scoresToRgba(scores, labels, 2);
    expect(Array.from(picked.slice(0, 3))).toEqual(Array.from(plain.slice(0, 3))); // zone 1 keeps its colour
    expect(picked[3]).toBeLessThan(plain[3]); // and fades a little
    expect(Array.from(picked.slice(4, 8))).not.toEqual(Array.from(plain.slice(4, 8))); // zone 2 highlighted
  });

  it("leaves weak and empty cells transparent", () => {
    const px = scoresToRgba(scores, labels, 0);
    expect(px[11]).toBe(0);
    expect(px[15]).toBe(0);
  });
});
