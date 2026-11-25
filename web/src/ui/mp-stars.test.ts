import { describe, expect, it } from "vitest";
import { backingDpr } from "./mp-stars";

describe("backingDpr", () => {
  it("keeps the device ratio, capped at 2, when the canvas is small", () => {
    expect(backingDpr(1440, 2000, 3)).toBe(2);
    expect(backingDpr(390, 2000, 1.5)).toBe(1.5);
  });
  it("lowers the ratio so w * h * dpr² stays at or below 16 M px", () => {
    const d = backingDpr(1440, 4300, 2);
    expect(d).toBeLessThan(2);
    expect(1440 * 4300 * d * d).toBeLessThanOrEqual(16e6 + 1e-6);
  });
  it("keeps the rounded canvas size at or below 16 M px", () => {
    for (const [w, h] of [[1440, 4300], [1439, 4301], [390, 9000]]) {
      const d = backingDpr(w, h, 2);
      expect(Math.floor(w * d) * Math.floor(h * d)).toBeLessThanOrEqual(16e6);
    }
  });
  it("never goes below 1", () => {
    expect(backingDpr(1440, 20_000, 2)).toBe(1);
  });
});
