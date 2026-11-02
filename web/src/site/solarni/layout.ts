// Solarni composition: the exact left-right mirror of the Poslovna one. The geometry comes from poslovna/shapes.ts (same margins, same ONE gap,
// same cuts); every point is flipped around the vertical axis, so the map sits top left, the title block top right, the results region bottom
// right and the GEO block bottom left. Pure placement, no look.
import { clipPathOf, compose, cutPolygon, insetPolygon, pointsOf, relative, type PanelKey, type Pt } from "../poslovna/shapes";

export type { PanelKey };
export interface Insets { top: number; bottom: number; left: number; right: number }
export interface Layout {
  /** keep map overlays this far from the map panel edges */
  insets(): Insets;
  stacked(): boolean;
}

const STACK_QUERY = "(max-width: 1000px)";
export const isStacked = (): boolean => matchMedia(STACK_QUERY).matches;

const mirror = (poly: Pt[], W: number): Pt[] => poly.map(([x, y]) => [W - x, y] as Pt).reverse();
const bbox = (poly: Pt[]) => {
  const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
};

function paintEdge(el: HTMLElement, rel: Pt[]): void {
  let svg = el.querySelector<SVGSVGElement>(":scope > svg.pn-edge");
  if (!svg) {
    svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "pn-edge");
    svg.setAttribute("aria-hidden", "true");
    svg.append(document.createElementNS("http://www.w3.org/2000/svg", "polygon"));
    el.prepend(svg);
  }
  const w = Math.max(...rel.map((p) => p[0])), h = Math.max(...rel.map((p) => p[1]));
  svg.setAttribute("viewBox", `0 0 ${w.toFixed(1)} ${h.toFixed(1)}`);
  svg.setAttribute("width", w.toFixed(1));
  svg.setAttribute("height", h.toFixed(1));
  svg.firstElementChild!.setAttribute("points", pointsOf(insetPolygon(rel, 0.75)));
}

export function mountComposition(comp: HTMLElement): Layout {
  const panels = new Map<PanelKey, HTMLElement>();
  comp.querySelectorAll<HTMLElement>("[data-shape]").forEach((el) => panels.set(el.dataset.shape as PanelKey, el));
  let insets: Insets = { top: 64, bottom: 56, left: 14, right: 90 };
  let stacked = false;

  const apply = (): void => {
    stacked = isStacked();
    comp.classList.toggle("sl-js", !stacked);
    if (stacked) {
      insets = { top: 64, bottom: 16, left: 12, right: 12 };
      for (const el of panels.values()) {
        el.style.left = el.style.top = el.style.width = el.style.height = "";
        const w = el.clientWidth, h = el.clientHeight;
        if (w && h) {
          const rel = cutPolygon(w, h, 26);
          el.style.clipPath = clipPathOf(rel);
          paintEdge(el, rel);
        }
      }
      return;
    }
    const W = comp.clientWidth, H = comp.clientHeight;
    if (!W || !H) return;
    const c = compose(W, H, 14, 10);
    const m = {} as Record<PanelKey, { poly: Pt[]; box: ReturnType<typeof bbox> }>;
    for (const k of Object.keys(c.panels) as PanelKey[]) {
      const poly = mirror(c.panels[k].poly, W);
      m[k] = { poly, box: bbox(poly) };
    }
    for (const [key, el] of panels) {
      const { poly, box } = m[key];
      el.style.left = `${box.x.toFixed(1)}px`;
      el.style.top = `${box.y.toFixed(1)}px`;
      el.style.width = `${box.w.toFixed(1)}px`;
      el.style.height = `${box.h.toFixed(1)}px`;
      const rel = relative(poly, box);
      el.style.clipPath = clipPathOf(rel);
      paintEdge(el, rel);
    }
    const px = (el: HTMLElement | undefined, name: string, v: number) => el?.style.setProperty(name, `${Math.round(v)}px`);
    // original panels, mirrored. intro (title) = top right, its left edge: vertical, then a diagonal that moves right going down.
    const cuts = c.cuts;
    const intro = m.intro, map = m.map, res = m.results, geo = m.geo;
    const xJ1 = W - cuts.xJ1, xJ3 = W - cuts.xJ3, xJ4 = W - cuts.xJ4, xJ5 = W - cuts.xJ5;
    // title block: wide text at the top (right of the vertical edge), controls below start right of the diagonal
    px(panels.get("intro"), "--tx", xJ1 - intro.box.x + 30);
    px(panels.get("intro"), "--cx", xJ3 - intro.box.x + 22);
    // map: top overlays stay left of the vertical edge, bottom overlays above the flat bottom
    px(panels.get("map"), "--mr", map.box.x + map.box.w - xJ1 + 12);
    px(panels.get("map"), "--mb", map.box.h - (cuts.yM - map.box.y) + 14);
    // results: the lower-left part (under the map, top at yM) holds the selected place, the raised right part (under the title) the rest
    const ax = geo.box.x + geo.box.w - res.box.x + 22;
    px(panels.get("results"), "--ax", ax);
    px(panels.get("results"), "--ay", cuts.yM - res.box.y + 16);
    px(panels.get("results"), "--aw", xJ4 - res.box.x - ax - 22);
    px(panels.get("results"), "--bx", xJ3 - res.box.x + 22);
    px(panels.get("results"), "--by", cuts.yA - res.box.y + 16);
    px(panels.get("results"), "--bw", res.box.x + res.box.w - xJ3 - 22 - 24);
    // GEO block: bottom left, its content sits in the wider lower part
    px(panels.get("geo"), "--gw", geo.box.w - 70);
    insets = { top: 64, bottom: map.box.h - (cuts.yM - map.box.y) + 14, left: 14, right: map.box.x + map.box.w - xJ1 + 12 };
    void xJ5;
  };

  new ResizeObserver(apply).observe(comp);
  matchMedia(STACK_QUERY).addEventListener("change", apply);
  apply();
  return { insets: () => insets, stacked: () => stacked };
}
