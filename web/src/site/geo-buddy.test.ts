import { describe, expect, it } from "vitest";
import { SIDE_SPRING, calmTarget, isBump, knockSpeed, sideIndex, springStep } from "./geo-buddy";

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

describe("side glide (SIDE_SPRING)", () => {
  // the same two stages geo-buddy runs: a low-passed goal, then the spring, at 60 fps over a 500 px switch
  function run() {
    const { k, zeta, tau } = SIDE_SPRING, c = 2 * Math.sqrt(k) * zeta, dt = 1 / 60;
    let x = 0, v = 0, g = 0, peak = 0, maxV = 0, still = 0;
    for (let i = 0; i < 180; i++) {
      g += (500 - g) * (1 - Math.exp(-dt / tau));
      [x, v] = springStep(x, v, g, k, c, dt);
      peak = Math.max(peak, x); maxV = Math.max(maxV, Math.abs(v));
      if (Math.abs(x - 500) > 20) still = (i + 1) * dt;
    }
    return { overshoot: (peak - 500) / 500, maxV, still };
  }
  it("is calm: one gentle overshoot, settled in about a second, slower than the old spring", () => {
    const r = run();
    expect(r.overshoot).toBeGreaterThan(0.01);
    expect(r.overshoot).toBeLessThan(0.07);
    expect(r.still).toBeGreaterThan(0.75);
    expect(r.still).toBeLessThan(1.3);
    expect(r.maxV).toBeLessThan(900);
  });
});

describe("knockSpeed", () => {
  it("always reads, never flings GEO off", () => {
    expect(knockSpeed(250)).toBe(420);
    expect(knockSpeed(1000)).toBe(500);
    expect(knockSpeed(5000)).toBe(640);
  });
});
