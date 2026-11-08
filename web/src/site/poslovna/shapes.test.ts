import { describe, expect, it } from "vitest";
import { compose, composeLayered, cutPolygon, edgePath, insetPolygon, type Pt, type PanelKey } from "./shapes";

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

// point in polygon (even-odd ray cast)
function inside(p: Pt, poly: Pt[]): boolean {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

describe("composeLayered", () => {
  for (const [W, H] of [[1440, 810], [1280, 700], [1920, 990], [1000, 640]]) {
    it(`joins map and results along one seam at ${W}x${H}`, () => {
      const { panels } = composeLayered(W, H, 14, 10);
      const m = panels.map.poly, r = panels.results.poly;
      // map [J1, TR, J6, J5, J4, J3, J2], results [(0,yA), J3, J4, J5, ..]: the seam vertices coincide within a pixel
      expect(Math.hypot(m[4][0] - r[2][0], m[4][1] - r[2][1])).toBeLessThan(1.5);
      const seamMid: Pt = [(m[4][0] + m[3][0]) / 2, (m[4][1] + m[3][1]) / 2];
      // both sides push half a pixel past the seam, so they overlap by one pixel and no hairline shows
      expect(distToPoly(seamMid, r)).toBeLessThan(1.01);
      expect(panels.map.stroke).toEqual([true, true, true, false, false, true, true]);
    });
    it(`tucks the back panels under the front region at ${W}x${H}`, () => {
      const { panels } = composeLayered(W, H, 14, 10);
      const front = [panels.map.poly, panels.results.poly];
      for (const k of ["intro", "geo"] as const) {
        const { poly, vis } = panels[k];
        expect(panels[k].front).toBe(false);
        // every clip vertex that lies outside the visible outline is covered by a front panel
        for (const p of poly) {
          if (inside(p, vis) || distToPoly(p, vis) < 0.5) continue;
          expect(front.some((f) => inside(p, f))).toBe(true);
        }
        expect(area(poly)).toBeGreaterThan(area(vis));
      }
    });
    it(`keeps every panel inside the margin at ${W}x${H}`, () => {
      const { panels } = composeLayered(W, H, 14, 10);
      for (const k of ["intro", "map", "results", "geo"] as const) for (const [x, y] of panels[k].poly) {
        expect(x).toBeGreaterThanOrEqual(13.9);
        expect(y).toBeGreaterThanOrEqual(13.9);
        expect(x).toBeLessThanOrEqual(W - 13.9);
        expect(y).toBeLessThanOrEqual(H - 13.9);
      }
      // the back blocks are pulled in from the margin by the offset
      expect(panels.intro.box.x).toBeCloseTo(24, 5);
      expect(panels.intro.box.y).toBeCloseTo(24, 5);
    });
  }
});

describe("edgePath", () => {
  it("closes a fully stroked polygon and leaves gaps where edges are off", () => {
    const sq: Pt[] = [[0, 0], [10, 0], [10, 10], [0, 10]];
    expect(edgePath(sq, [true, true, true, true])).toBe("M0.0,0.0L10.0,0.0L10.0,10.0L0.0,10.0Z");
    expect(edgePath(sq, [true, false, true, true])).toBe("M10.0,10.0L0.0,10.0L0.0,0.0L10.0,0.0");
    expect(edgePath(sq, [true, false, true, false])).toBe("M0.0,0.0L10.0,0.0M10.0,10.0L0.0,10.0");
  });
});

describe("cutPolygon", () => {
  it("cuts two opposite corners", () => {
    expect(cutPolygon(200, 100, 20)).toHaveLength(6);
  });
});
