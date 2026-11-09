import { describe, expect, it } from "vitest";
import { calmTarget, isBump, sideIndex, springStep } from "./geo-buddy";

describe("sideIndex", () => {
  it("sends GEO to the side away from the pointer", () => {
    expect(sideIndex(0, 0.8)).toBe(1); // pointer right, GEO left
    expect(sideIndex(1, 0.2)).toBe(0); // pointer left, GEO right
  });
  it("holds its side in the middle band, so it does not flip back and forth", () => {
    expect(sideIndex(0, 0.52)).toBe(0);
    expect(sideIndex(1, 0.52)).toBe(1);
    expect(sideIndex(1, 0.46)).toBe(1);
    expect(sideIndex(0, 0.54)).toBe(0);
  });
});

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

describe("calmTarget", () => {
  const h = { x: 500, y: 200 };
  it("stays home while the pointer is far away", () => {
    expect(calmTarget(h, 1200, 900, 17, 300)).toEqual(h);
  });
  it("leans towards a near pointer, never more than the reach, never onto the pointer", () => {
    const t = calmTarget(h, 560, 200, 17, 300);
    expect(t.x).toBeGreaterThan(500);
    expect(t.x - 500).toBeLessThanOrEqual(17);
    expect(t.y).toBe(200);
    const close = calmTarget(h, 505, 200, 17, 300);
    expect(close.x).toBeLessThan(505 + 17);
  });
});
