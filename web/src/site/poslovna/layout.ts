// Puts the four panels of the composition in place. Wide screens: the map and the results join into one front region and the intro and GEO
// blocks sit one layer behind it (shapes.ts composeLayered). Phones: they stack, each with two cut corners.
import { clipPathOf, composeLayered, cutPolygon, edgePath, insetPolygon, relative, type PanelKey, type Pt } from "./shapes";

export interface Insets { left: number; bottom: number; top: number }

export interface Layout {
  /** how far the map's overlays must stay from the left and the bottom edge of the map panel, in pixels */
  insets(): Insets;
  stacked(): boolean;
}

const STACK_QUERY = "(max-width: 900px)";
export const isStacked = (): boolean => matchMedia(STACK_QUERY).matches;

function paintEdge(el: HTMLElement, rel: Pt[], stroke: boolean[] = rel.map(() => true)) {
  let svg = el.querySelector<SVGSVGElement>(":scope > svg.pl-edge");
  if (!svg) {
    svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "pl-edge");
    svg.setAttribute("aria-hidden", "true");
    svg.append(document.createElementNS("http://www.w3.org/2000/svg", "path"));
    el.prepend(svg);
  }
  const w = Math.max(...rel.map((p) => p[0])), h = Math.max(...rel.map((p) => p[1]));
  svg.setAttribute("viewBox", `0 0 ${w.toFixed(1)} ${h.toFixed(1)}`);
  svg.setAttribute("width", w.toFixed(1));
  svg.setAttribute("height", h.toFixed(1));
  // the stroke sits just inside the clip, so the full line width stays visible; seams and tucked edges stay open
  svg.firstElementChild!.setAttribute("d", edgePath(insetPolygon(rel, 0.75), stroke));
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
        delete el.dataset.layer;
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
    const c = composeLayered(W, H, 14, 10);
    for (const [key, el] of panels) {
      const { poly, box, stroke, front } = c.panels[key];
      el.style.left = `${box.x.toFixed(1)}px`;
      el.style.top = `${box.y.toFixed(1)}px`;
      el.style.width = `${box.w.toFixed(1)}px`;
      el.style.height = `${box.h.toFixed(1)}px`;
      el.dataset.layer = front ? "front" : "back";
      const rel = relative(poly, box);
      el.style.clipPath = clipPathOf(rel);
      paintEdge(el, rel, stroke);
    }
    const px = (el: HTMLElement | undefined, name: string, v: number) => el?.style.setProperty(name, `${Math.round(v)}px`);
    // content hangs off the VISIBLE outline (`vis`), not the clip, because the back panels reach under the front ones
    // intro: [(0,0), J1, J2, J3, (0,yA)], map: [J1, TR, J6, J5, J4, J3, J2], results: [(0,yA), J3, J4, J5, J8, ..], geo: [J5, J6, ..]
    const intro = c.panels.intro, map = c.panels.map, res = c.panels.results;
    // the intro sits offset behind, so its text moves back onto the same left column as the results text
    const il = Math.max(18, res.box.x + 28 - intro.box.x);
    px(panels.get("intro"), "--il", il);
    px(panels.get("intro"), "--iw", intro.vis[3][0] - intro.box.x - il - 26);
    px(panels.get("map"), "--tl", map.vis[0][0] - map.box.x + 12);
    px(panels.get("map"), "--bl", map.vis[4][0] - map.box.x + 18);
    px(panels.get("map"), "--bb", map.box.h - (map.vis[4][1] - map.box.y) + 10);
    const lw = Math.min(res.vis[1][0] - res.box.x - 28 - 24, 500);
    const rx = 28 + lw + 22;
    px(panels.get("results"), "--lw", lw);
    px(panels.get("results"), "--rx", rx);
    px(panels.get("results"), "--ry", res.vis[2][1] - res.box.y + 14);
    px(panels.get("results"), "--rw", res.vis[4][0] - res.box.x - rx - 26);
    const geo = c.panels.geo;
    px(panels.get("geo"), "--gt", geo.vis[1][1] - geo.box.y + 12);
    px(panels.get("geo"), "--gl", geo.vis[0][0] - geo.box.x + 34);
    insets = { left: map.vis[4][0] - map.box.x + 24, bottom: map.box.h - (map.vis[4][1] - map.box.y) + 48, top: 64 };
  };

  new ResizeObserver(apply).observe(comp);
  panels.forEach((el) => new ResizeObserver(() => { if (stacked) apply(); }).observe(el));
  matchMedia(STACK_QUERY).addEventListener("change", apply);
  apply();
  return { insets: () => insets, stacked: () => stacked };
}
