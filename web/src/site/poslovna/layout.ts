// Puts the four panels of the composition in place. Wide screens: the panels interlock (shapes.ts). Phones: they stack, each with two cut corners.
import { clipPathOf, compose, cutPolygon, insetPolygon, pointsOf, relative, type PanelKey, type Pt } from "./shapes";

export interface Insets { left: number; bottom: number; top: number }

export interface Layout {
  /** how far the map's overlays must stay from the left and the bottom edge of the map panel, in pixels */
  insets(): Insets;
  stacked(): boolean;
}

const STACK_QUERY = "(max-width: 900px)";
export const isStacked = (): boolean => matchMedia(STACK_QUERY).matches;

function paintEdge(el: HTMLElement, rel: Pt[]) {
  let svg = el.querySelector<SVGSVGElement>(":scope > svg.pl-edge");
  if (!svg) {
    svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "pl-edge");
    svg.setAttribute("aria-hidden", "true");
    svg.append(document.createElementNS("http://www.w3.org/2000/svg", "polygon"));
    el.prepend(svg);
  }
  const w = Math.max(...rel.map((p) => p[0])), h = Math.max(...rel.map((p) => p[1]));
  svg.setAttribute("viewBox", `0 0 ${w.toFixed(1)} ${h.toFixed(1)}`);
  svg.setAttribute("width", w.toFixed(1));
  svg.setAttribute("height", h.toFixed(1));
  // the stroke sits just inside the clip, so the full line width stays visible
  svg.firstElementChild!.setAttribute("points", pointsOf(insetPolygon(rel, 0.75)));
}

export function mountComposition(comp: HTMLElement): Layout {
  const panels = new Map<PanelKey, HTMLElement>();
  comp.querySelectorAll<HTMLElement>("[data-shape]").forEach((el) => panels.set(el.dataset.shape as PanelKey, el));
  let insets: Insets = { left: 40, bottom: 56, top: 64 };
  let stacked = false;

  const apply = () => {
    stacked = isStacked();
    comp.classList.toggle("pl-js", !stacked);
    if (stacked) {
      insets = { left: 16, bottom: 16, top: 64 };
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
    for (const [key, el] of panels) {
      const { poly, box } = c.panels[key];
      el.style.left = `${box.x.toFixed(1)}px`;
      el.style.top = `${box.y.toFixed(1)}px`;
      el.style.width = `${box.w.toFixed(1)}px`;
      el.style.height = `${box.h.toFixed(1)}px`;
      const rel = relative(poly, box);
      el.style.clipPath = clipPathOf(rel);
      paintEdge(el, rel);
    }
    const px = (el: HTMLElement | undefined, name: string, v: number) => el?.style.setProperty(name, `${Math.round(v)}px`);
    // intro: [(0,0), J1, J2, J3, (0,yA)], map: [J1, TR, J6, J5, J4, J3, J2], results: [(0,yA), J3, J4, J5, J8, ..]
    const intro = c.panels.intro, map = c.panels.map, res = c.panels.results;
    px(panels.get("intro"), "--iw", intro.poly[3][0] - intro.box.x - 28 - 26);
    px(panels.get("map"), "--tl", map.poly[0][0] - map.box.x + 12);
    px(panels.get("map"), "--bl", map.poly[4][0] - map.box.x + 18);
    px(panels.get("map"), "--bb", map.box.h - (map.poly[4][1] - map.box.y) + 10);
    const lw = Math.min(res.poly[1][0] - res.box.x - 28 - 24, 500);
    const rx = 28 + lw + 22;
    px(panels.get("results"), "--lw", lw);
    px(panels.get("results"), "--rx", rx);
    px(panels.get("results"), "--ry", res.poly[2][1] - res.box.y + 14);
    px(panels.get("results"), "--rw", res.poly[4][0] - res.box.x - rx - 26);
    const geo = c.panels.geo;
    px(panels.get("geo"), "--gt", geo.poly[1][1] - geo.box.y + 12);
    px(panels.get("geo"), "--gl", geo.poly[0][0] - geo.box.x + 34);
    insets = { left: map.poly[4][0] - map.box.x + 24, bottom: map.box.h - (map.poly[4][1] - map.box.y) + 48, top: 64 };
  };

  new ResizeObserver(apply).observe(comp);
  panels.forEach((el) => new ResizeObserver(() => { if (stacked) apply(); }).observe(el));
  matchMedia(STACK_QUERY).addEventListener("change", apply);
  apply();
  return { insets: () => insets, stacked: () => stacked };
}
