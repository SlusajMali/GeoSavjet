// The four interlocking panels of the Poslovna lokacija composition (Layout_design2): a notched top-left block, a large top-right map,
// a large bottom-left results region and a slanted bottom-right block. Pure geometry, no DOM: the page calls `compose` with its pixel size
// and every panel gets a clip-path polygon whose edges run parallel to its neighbours at ONE uniform gap, at any viewport size.

export type Pt = [number, number];
export type PanelKey = "intro" | "map" | "results" | "geo";

export interface Panel {
  /** polygon in composition pixels, already inset by half the gap (clockwise on screen) */
  poly: Pt[];
  /** bounding box of the polygon in composition pixels */
  box: { x: number; y: number; w: number; h: number };
}

export interface Composition {
  panels: Record<PanelKey, Panel>;
  /** the cut positions, in composition pixels before the inset (the content layout hangs off them) */
  cuts: { xJ1: number; xJ3: number; xJ4: number; xJ5: number; xJ8: number; yA: number; yM: number; yJ6: number };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Moves every edge of a clockwise (screen coordinates) polygon `d` pixels towards its inside and re-joins the edges at their corners.
 * Works for convex and reflex corners alike, which is what the notches need.
 */
export function insetPolygon(poly: Pt[], d: number | number[]): Pt[] {
  const n = poly.length;
  const lines = poly.map((p, i) => {
    const q = poly[(i + 1) % n];
    const dx = q[0] - p[0], dy = q[1] - p[1];
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len;
    // per-edge distance when an array is given (edge i runs from poly[i] to poly[i+1]); a negative distance pushes the edge outwards
    const di = typeof d === "number" ? d : d[i];
    // clockwise on screen: the inside is on the right of the direction of travel, that is (-uy, ux)
    return { px: p[0] - uy * di, py: p[1] + ux * di, ux, uy };
  });
  return lines.map((b, i) => {
    const a = lines[(i + n - 1) % n];
    const cross = a.ux * b.uy - a.uy * b.ux;
    if (Math.abs(cross) < 1e-9) return [b.px, b.py] as Pt;
    const t = ((b.px - a.px) * b.uy - (b.py - a.py) * b.ux) / cross;
    return [a.px + a.ux * t, a.py + a.uy * t] as Pt;
  });
}

function boxOf(poly: Pt[]): Panel["box"] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of poly) {
    x0 = Math.min(x0, x); x1 = Math.max(x1, x);
    y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** W x H is the composition area in pixels; `margin` is the outer margin, `gap` the one uniform gap between panels. */
/** The cut lines shared by both compositions: the rectangle that reaches half a gap beyond the margin, and the joints J1..J8 on it. */
function frame(W: number, H: number, margin: number, gap: number) {
  const o = margin - gap / 2;
  const w = W - 2 * o, h = H - 2 * o;
  const yA = clamp(h * 0.43, 330, h * 0.54);
  const yM = clamp(h * 0.64, yA + 150, h - 200);
  const xJ1 = w * 0.39, xJ3 = w * 0.33, xJ4 = w * 0.37, xJ5 = w * 0.74, xJ8 = w * 0.7;
  const yJ2 = clamp(h * 0.3, 160, yA - 80);
  const yJ6 = yM + clamp(h * 0.04, 20, 36);
  const P = (x: number, y: number): Pt => [o + x, o + y];
  const J1 = P(xJ1, 0), J2 = P(xJ1, yJ2), J3 = P(xJ3, yA), J4 = P(xJ4, yM), J5 = P(xJ5, yM), J6 = P(w, yJ6), J8 = P(xJ8, yM + (h - yM) * 0.55);
  const cuts = { xJ1: o + xJ1, xJ3: o + xJ3, xJ4: o + xJ4, xJ5: o + xJ5, xJ8: o + xJ8, yA: o + yA, yM: o + yM, yJ6: o + yJ6 };
  return { w, h, yA, xJ8, P, J1, J2, J3, J4, J5, J6, J8, cuts };
}

export function compose(W: number, H: number, margin = 14, gap = 10): Composition {
  // tile the rectangle that reaches half a gap beyond the margin, then inset everything by half a gap
  const { w, h, yA, xJ8, P, J1, J2, J3, J4, J5, J6, J8, cuts } = frame(W, H, margin, gap);
  const raw: Record<PanelKey, Pt[]> = {
    intro: [P(0, 0), J1, J2, J3, P(0, yA)],
    map: [J1, P(w, 0), J6, J5, J4, J3, J2],
    results: [P(0, yA), J3, J4, J5, J8, P(xJ8, h), P(0, h)],
    geo: [J5, J6, P(w, h), P(xJ8, h), J8],
  };
  const panels = {} as Record<PanelKey, Panel>;
  for (const k of Object.keys(raw) as PanelKey[]) {
    const poly = insetPolygon(raw[k], gap / 2);
    panels[k] = { poly, box: boxOf(poly) };
  }
  return { panels, cuts };
}

export interface LayeredPanel extends Panel {
  /** the part of the panel that stays visible (the back panels tuck under the front ones); same vertex order as `poly`, for content layout */
  vis: Pt[];
  /** per edge of `poly`: draw the outline on it or not (seams and tucked edges stay unstroked) */
  stroke: boolean[];
  /** front panels (map, results) sit above the back ones (intro, GEO) */
  front: boolean;
}

export interface LayeredComposition {
  panels: Record<PanelKey, LayeredPanel>;
  cuts: Composition["cuts"];
}

/**
 * Poslovna variant of the same cuts: the map and the results region join along their shared edge into one connected front region,
 * and the intro and GEO blocks sit one layer behind it. The back blocks are pulled in from the outer margin by `offset` and their inner
 * edges reach `tuck` pixels under the front region, so the front outline runs over them instead of leaving a gap. The outer margin is
 * still the same inset logic as `compose`.
 */
export function composeLayered(W: number, H: number, margin = 14, gap = 10, offset = 10, tuck = 14): LayeredComposition {
  const { w, h, yA, xJ8, P, J1, J2, J3, J4, J5, J6, J8, cuts } = frame(W, H, margin, gap);
  const edge = gap / 2; // outer margin edge of a front panel
  const back = gap / 2 + offset; // outer margin edge of a back panel
  const seam = -0.5; // map and results overlap by one pixel, so no hairline of background shows between them
  // e = outer edge, s = seam between the two front panels, f = front edge facing a back panel, t = back edge tucked under the front
  type K = "e" | "s" | "f" | "t";
  const spec: Record<PanelKey, { pts: Pt[]; kinds: K[] }> = {
    intro: { pts: [P(0, 0), J1, J2, J3, P(0, yA)], kinds: ["e", "t", "t", "t", "e"] },
    map: { pts: [J1, P(w, 0), J6, J5, J4, J3, J2], kinds: ["e", "e", "f", "s", "s", "f", "f"] },
    results: { pts: [P(0, yA), J3, J4, J5, J8, P(xJ8, h), P(0, h)], kinds: ["f", "s", "s", "f", "f", "e", "e"] },
    geo: { pts: [J5, J6, P(w, h), P(xJ8, h), J8], kinds: ["t", "e", "e", "t", "t"] },
  };
  const panels = {} as Record<PanelKey, LayeredPanel>;
  for (const k of Object.keys(spec) as PanelKey[]) {
    const front = k === "map" || k === "results";
    const { pts, kinds } = spec[k];
    const dist = (vis: boolean) => kinds.map((kd) => (kd === "e" ? (front ? edge : back) : kd === "s" ? seam : kd === "t" && !vis ? -tuck : 0));
    const poly = insetPolygon(pts, dist(false));
    const vis = insetPolygon(pts, dist(true));
    panels[k] = { poly, vis, box: boxOf(poly), stroke: kinds.map((kd) => kd === "e" || kd === "f"), front };
  }
  return { panels, cuts };
}

/** SVG path that strokes only the flagged edges of a polygon (edge i runs from poly[i] to poly[i+1]); runs of flagged edges join cleanly. */
export function edgePath(poly: Pt[], stroke: boolean[]): string {
  const n = poly.length;
  const f = (p: Pt) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`;
  if (stroke.every(Boolean)) return `M${poly.map(f).join("L")}Z`;
  // start right after an unstroked edge, so every run is one continuous line
  const start = stroke.findIndex((s, i) => s && !stroke[(i + n - 1) % n]);
  if (start < 0) return "";
  let d = "";
  let open = false;
  for (let j = 0; j < n; j++) {
    const i = (start + j) % n;
    if (!stroke[i]) { open = false; continue; }
    if (!open) { d += `M${f(poly[i])}`; open = true; }
    d += `L${f(poly[(i + 1) % n])}`;
  }
  return d;
}

/** Polygon with the top-left and bottom-right corners cut, for the stacked phone layout. */
export function cutPolygon(w: number, h: number, cut = 26): Pt[] {
  const c = Math.min(cut, w / 4, h / 4);
  return [[c, 0], [w, 0], [w, h - c], [w - c, h], [0, h], [0, c]];
}

/** Polygon points relative to a box, for `clip-path: polygon(...)` and the SVG outline. */
export function relative(poly: Pt[], box: { x: number; y: number }): Pt[] {
  return poly.map(([x, y]) => [x - box.x, y - box.y] as Pt);
}

export const clipPathOf = (poly: Pt[]): string => `polygon(${poly.map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join(",")})`;
export const pointsOf = (poly: Pt[]): string => poly.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
