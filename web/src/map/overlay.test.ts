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
  const hex = (c: readonly number[]) => "#" + c.slice(0, 3).map((x) => x.toString(16).padStart(2, "0")).join("").toUpperCase();

  it("is the owner's 5 steps: dark blue, light blue, then vrlo pogodno split by the index into yellow, orange, amber", async () => {
    const { classColor } = await import("./overlay");
    expect(hex(classColor(3, 30))).toBe("#2A5DA8");
    expect(hex(classColor(2, 70))).toBe("#3FA9DA");
    expect(hex(classColor(1, 76))).toBe("#F2D35B");
    expect(hex(classColor(1, 84))).toBe("#F2D35B");
    expect(hex(classColor(1, 85))).toBe("#FC8A63");
    expect(hex(classColor(1, 94))).toBe("#FC8A63");
    expect(hex(classColor(1, 95))).toBe("#C25E00");
    expect(hex(classColor(1, 100))).toBe("#C25E00");
  });

  it("leaves nepogodno, no data and masked cells without colour", async () => {
    const { classColor } = await import("./overlay");
    for (const c of [0, 4, 255]) expect(classColor(c, 90)[3]).toBe(0);
    for (const c of [1, 2, 3]) expect(classColor(c, 90)[3]).toBeGreaterThan(0);
  });

  it("paints a class grid by class and index, highlights the selected zone and fades the others", async () => {
    const { classesToRgba, classColor } = await import("./overlay");
    const classes = Uint8Array.from([1, 2, 3, 4, 1]);
    const scores = Uint8Array.from([96, 70, 30, 10, 80]);
    const labels = Int32Array.from([1, 2, 0, 0, 1]);
    const plain = classesToRgba(classes, scores, labels, 0);
    expect(Array.from(plain.slice(0, 4))).toEqual(classColor(1, 96));
    expect(Array.from(plain.slice(8, 12))).toEqual(classColor(3, 30));
    expect(Array.from(plain.slice(16, 20))).toEqual(classColor(1, 80));
    expect(plain[15]).toBe(0);
    const picked = classesToRgba(classes, scores, labels, 2);
    expect(picked[3]).toBeLessThan(plain[3]);
    expect(Array.from(picked.slice(4, 8))).not.toEqual(Array.from(plain.slice(4, 8)));
  });

  it("gives a CSS colour per class and index for the legend and the rating bars", async () => {
    const { classCss } = await import("./overlay");
    expect(classCss(1, 95)).toBe("#C25E00");
    expect(classCss(1, 90)).toBe("#FC8A63");
    expect(classCss(1, 0)).toBe("#F2D35B");
    expect(classCss(2, 70)).toBe("#3FA9DA");
    expect(classCss(4, 10)).toBeNull();
  });
});

describe("neighbour layer (model v2)", () => {
  it("uses the same class colours at about 28 % of the normal opacity", async () => {
    const { classesToRgba, NEIGHBOUR_ALPHA } = await import("./overlay");
    const classes = Uint8Array.from([1, 2, 4]);
    const scores = Uint8Array.from([96, 70, 10]);
    const none = new Int32Array(0);
    const full = classesToRgba(classes, scores, none, 0);
    const nb = classesToRgba(classes, scores, none, 0, NEIGHBOUR_ALPHA);
    expect(Array.from(nb.slice(0, 3))).toEqual(Array.from(full.slice(0, 3)));
    expect(nb[3]).toBe(Math.round(full[3] * 0.28));
    expect(nb[7]).toBe(NEIGHBOUR_ALPHA);
    expect(nb[11]).toBe(0);
  });
});
