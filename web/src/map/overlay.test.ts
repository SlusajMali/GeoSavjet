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

describe("class ramp (model v2)", () => {
  it("is the live v1 colours: orange vrlo pogodno, light blue uz ograničenja, deep blue manje pogodno", async () => {
    const { CLASS_RAMP, RAMP } = await import("./overlay");
    const hex = (c: readonly number[]) => "#" + c.map((x) => x.toString(16).padStart(2, "0")).join("").toUpperCase();
    expect(hex(CLASS_RAMP[1])).toBe("#FC8A63");
    expect(hex(CLASS_RAMP[2])).toBe("#3FA9DA");
    expect(hex(CLASS_RAMP[3])).toBe("#2A5DA8");
    // the same colours as the v1 score ramp, so the owner sees one scale
    const v1 = RAMP.map(([, c]) => hex(c));
    for (const k of [1, 2, 3] as const) expect(v1).toContain(hex(CLASS_RAMP[k]));
  });

  it("leaves nepogodno, no data and masked cells without colour", async () => {
    const { classColor } = await import("./overlay");
    for (const c of [0, 4, 255]) expect(classColor(c)[3]).toBe(0);
    for (const c of [1, 2, 3]) expect(classColor(c)[3]).toBeGreaterThan(0);
  });

  it("paints a class grid, highlights the selected zone and fades the others", async () => {
    const { classesToRgba, classColor } = await import("./overlay");
    const classes = Uint8Array.from([1, 2, 3, 4]);
    const labels = Int32Array.from([1, 2, 0, 0]);
    const plain = classesToRgba(classes, labels, 0);
    expect(Array.from(plain.slice(0, 4))).toEqual(classColor(1));
    expect(Array.from(plain.slice(8, 12))).toEqual(classColor(3));
    expect(plain[15]).toBe(0);
    const picked = classesToRgba(classes, labels, 2);
    expect(picked[3]).toBeLessThan(plain[3]);
    expect(Array.from(picked.slice(4, 8))).not.toEqual(Array.from(plain.slice(4, 8)));
  });

  it("gives a CSS colour per class for the legend and the rating bars", async () => {
    const { classCss } = await import("./overlay");
    expect(classCss(1)).toBe("#FC8A63");
    expect(classCss(4)).toBeNull();
  });
});
