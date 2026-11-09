import { describe, expect, it } from "vitest";
import { isBump, springStep } from "./geo-buddy";

describe("springStep", () => {
  it("settles on the target without blowing up at frame-sized steps", () => {
    let x = 0, v = 0;
    for (let i = 0; i < 600; i++) [x, v] = springStep(x, v, 100, 38, 2 * Math.sqrt(38) * 0.62, 1 / 60);
    expect(x).toBeCloseTo(100, 1);
    expect(Math.abs(v)).toBeLessThan(0.5);
  });
  it("lags behind: after a tenth of a second it is still on the way", () => {
    let x = 0, v = 0;
    for (let i = 0; i < 6; i++) [x, v] = springStep(x, v, 100, 7, 2 * Math.sqrt(7) * 0.95, 1 / 60);
    expect(x).toBeGreaterThan(0);
    expect(x).toBeLessThan(20);
  });
});

describe("isBump", () => {
  it("needs both contact and a moving pointer", () => {
    expect(isBump(10, 400, 0, 40)).toBe(true);
    expect(isBump(10, 20, 0, 40)).toBe(false); // resting pointer touching GEO
    expect(isBump(80, 900, 0, 40)).toBe(false); // fast but far
  });
});
