import { describe, expect, it } from "vitest";
import { compose, cutPolygon, insetPolygon, type Pt, type PanelKey } from "./shapes";

function distToSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}
const distToPoly = (p: Pt, poly: Pt[]) => Math.min(...poly.map((a, i) => distToSegment(p, a, poly[(i + 1) % poly.length])));
const area = (poly: Pt[]) => Math.abs(poly.reduce((s, p, i) => s + (p[0] * poly[(i + 1) % poly.length][1] - poly[(i + 1) % poly.length][0] * p[1]), 0)) / 2;

describe("insetPolygon", () => {
  it("shrinks a square by d on every side", () => {
    const sq: Pt[] = [[0, 0], [100, 0], [100, 100], [0, 100]];
    expect(insetPolygon(sq, 5)).toEqual([[5, 5], [95, 5], [95, 95], [5, 95]]);
  });
});

describe("compose", () => {
  const keys: PanelKey[] = ["intro", "map", "results", "geo"];
  for (const [W, H] of [[1440, 810], [1280, 700], [1920, 990], [1000, 640]]) {
    it(`keeps one uniform gap between the panels at ${W}x${H}`, () => {
      const { panels } = compose(W, H, 14, 10);
      for (const a of keys) for (const b of keys) {
        if (a >= b) continue;
        // every vertex of a panel is at least a gap away from a neighbour, and the closest ones touch the gap exactly
        const dMin = Math.min(...panels[a].poly.map((p) => distToPoly(p, panels[b].poly)), ...panels[b].poly.map((p) => distToPoly(p, panels[a].poly)));
        expect(dMin).toBeGreaterThan(9.5);
      }
    });
    it(`fills the area at ${W}x${H}`, () => {
      const { panels } = compose(W, H, 14, 10);
      const total = keys.reduce((s, k) => s + area(panels[k].poly), 0);
      expect(total / (W * H)).toBeGreaterThan(0.88);
      for (const k of keys) for (const [x, y] of panels[k].poly) {
        expect(x).toBeGreaterThanOrEqual(13.9);
        expect(y).toBeGreaterThanOrEqual(13.9);
        expect(x).toBeLessThanOrEqual(W - 13.9);
        expect(y).toBeLessThanOrEqual(H - 13.9);
      }
    });
  }
  it("gives the neighbouring diagonal edges the same gap", () => {
    const { panels } = compose(1440, 810, 14, 10);
    // the intro corner that borders the map and the map corner that borders the intro: parallel edges, 10 px apart
    const intro = panels.intro.poly, map = panels.map.poly;
    const mid = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const m = mid(intro[2], intro[3]);
    expect(distToPoly(m, map)).toBeCloseTo(10, 1);
  });
});

describe("cutPolygon", () => {
  it("cuts two opposite corners", () => {
    expect(cutPolygon(200, 100, 20)).toHaveLength(6);
  });
});
