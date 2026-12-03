// Moja parcela "Gdje saditi": the parcel's 20 m cells over past growing seasons, on the big map (season switch, hover) and in
// the advice panel (verdict, per-season numbers, one small map per season). Maths in analysis/cropstatus, text in explain/cropstatus.
import type { Map as MapLibreMap } from "maplibre-gl";
import { plantingView, type PlantingView, type SeasonGrid } from "../analysis/cropstatus";
import { PLANT_ALL, PLANT_CANT, PLANT_STATES, PLANT_TITLE, plantBestLine, plantSceneLine, plantVerdict, plantWeakLine, ZONE_STATES } from "../explain/cropstatus";
import { h } from "./dom";
import { kakoZnamo } from "./kakoznamo";
import { ZONE_RAMP, type StatusState } from "./mp-zones";

/** A season view ready to draw: the grid and what it says. */
export interface Plant { grid: SeasonGrid; view: PlantingView }

export function plantOf(st: StatusState): Plant | null {
  if (st.kind !== "ok" || !st.status.seasons) return null;
  const view = plantingView(st.status.seasons);
  return view ? { grid: st.status.seasons, view } : null;
}

const RGB = ZONE_RAMP.map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)));
const SPREAD = 0.06; // NDVI difference from the parcel median that reaches the ends of the ramp
const dec = (n: number | null) => (n === null ? "" : n.toFixed(2).replace(".", ","));

/** Values of one season, or the mean of all seasons ("all"). */
const layer = (p: Plant, year: string) => (year === "all" ? p.view.mean : p.grid.years.find((y) => y.year === year)!.ndvi);

/** Paints the cells inside the outline on the ramp (weaker orange, average midnight, stronger blue) and, when asked, outlines the best set. */
export function paintCells(cv: HTMLCanvasElement, p: Plant, year: string, cell: number, outline: boolean): void {
  const { width: w, height: hg } = p.grid, v = layer(p, year);
  const vals = p.view.cells.map((i) => v[i]).sort((a, b) => a - b), med = vals[vals.length >> 1];
  cv.width = w * cell; cv.height = hg * cell;
  const g = cv.getContext("2d");
  if (!g) return;
  for (const k of p.view.cells) {
    const t = Math.max(-1, Math.min(1, (v[k] - med) / SPREAD)), a = RGB[1], b = t < 0 ? RGB[0] : RGB[2], q = Math.abs(t);
    g.fillStyle = `rgba(${a.map((x, i) => Math.round(x + (b[i] - x) * q)).join(",")},.9)`;
    g.fillRect((k % w) * cell, Math.floor(k / w) * cell, cell, cell);
  }
  if (!outline) return;
  const best = new Set(p.view.best);
  g.strokeStyle = "#E8EEF3"; g.lineWidth = Math.max(2, cell / 8); g.beginPath();
  for (const k of best) {
    const c = k % w, x = c * cell, y = Math.floor(k / w) * cell;
    if (!best.has(k - w)) { g.moveTo(x, y); g.lineTo(x + cell, y); }
    if (!best.has(k + w)) { g.moveTo(x, y + cell); g.lineTo(x + cell, y + cell); }
    if (c === 0 || !best.has(k - 1)) { g.moveTo(x, y); g.lineTo(x, y + cell); }
    if (c === w - 1 || !best.has(k + 1)) { g.moveTo(x + cell, y); g.lineTo(x + cell, y + cell); }
  }
  g.stroke();
}

const ready = (map: MapLibreMap, fn: () => void) => (map.loaded() || map.isStyleLoaded() ? fn() : void map.once("load", fn));

/** Draws the season cells on the big map (null clears them). */
export function setPlantLayer(map: MapLibreMap, p: Plant | null, year: string): void {
  ready(map, () => {
    if (map.getLayer("mp-plant")) map.removeLayer("mp-plant");
    if (map.getSource("mp-plant")) map.removeSource("mp-plant");
    const fill = map.getLayer("mp-outline-fill") ? "mp-outline-fill" : null;
    if (!p) return;
    if (fill) map.setLayoutProperty(fill, "visibility", "none");
    const cv = document.createElement("canvas");
    paintCells(cv, p, year, Math.max(8, Math.min(24, Math.floor(1600 / Math.max(p.grid.width, p.grid.height)))), true);
    const [w, s, e, n] = p.grid.bbox;
    map.addSource("mp-plant", { type: "image", url: cv.toDataURL("image/png"), coordinates: [[w, n], [e, n], [e, s], [w, s]] });
    map.addLayer({ id: "mp-plant", type: "raster", source: "mp-plant", paint: { "raster-fade-duration": 0, "raster-resampling": "nearest" } }, map.getLayer("mp-outline-line") ? "mp-outline-line" : undefined);
  });
}

/** The hover line for the cell under a map point, null outside the drawn cells. */
export function cellTip(p: Plant, lon: number, lat: number): string | null {
  const [w, s, e, n] = p.grid.bbox;
  const c = Math.floor(((lon - w) / (e - w)) * p.grid.width), r = Math.floor(((n - lat) / (n - s)) * p.grid.height);
  if (c < 0 || r < 0 || c >= p.grid.width || r >= p.grid.height) return null;
  const k = r * p.grid.width + c;
  if (!Number.isFinite(p.view.mean[k])) return null;
  const vals = p.grid.years.map((y) => `${y.year}: ${dec(y.ndvi[k])}`).join(", ");
  return `Kvadrat 20 x 20 m\n${vals}${p.view.best.includes(k) ? `\nnajjače u svakoj sezoni` : ""}`;
}

const yearRow = (years: string[], v: Record<string, number | null>) =>
  h("p", { class: "mpg-yr" }, ...years.map((y) => h("span", {}, y, h("b", { text: dec(v[y]) }))));

/** Fills the "Gdje saditi" panel: advice first, then the numbers per season, then one small map per season. */
export function renderGdje(panel: HTMLElement, st: StatusState, hasPolygon: boolean, act: { retry(): void; draw(): void }): void {
  const kids: (HTMLElement | string)[] = [h("h3", { class: "mp-h", attrs: { id: "h-mp-gdje" }, text: PLANT_TITLE })];
  const p = plantOf(st);
  panel.toggleAttribute("aria-busy", st.kind === "loading");
  if (!hasPolygon) {
    const b = h("button", { class: "btn ghost", attrs: { type: "button" }, text: "Nacrtaj granicu" });
    b.addEventListener("click", act.draw);
    kids.push(h("p", { class: "mpg-state", text: PLANT_STATES.point }), b);
  } else if (st.kind === "loading") kids.push(h("p", { class: "mpg-state", text: ZONE_STATES.loading.body }));
  else if (st.kind === "error") {
    const b = h("button", { class: "btn ghost", attrs: { type: "button" }, text: "Pokušaj ponovo" });
    b.addEventListener("click", act.retry);
    kids.push(h("p", { class: "mpg-state", text: (st.code === "search" ? ZONE_STATES.search : ZONE_STATES.allFailed).body }), b);
  } else if (!p) kids.push(h("p", { class: "mpg-state", text: PLANT_STATES.few }));
  else {
    const { view, grid } = p, ys = view.years;
    const multi = h("div", { class: "mpg-multi" });
    for (const y of grid.years) {
      const cv = document.createElement("canvas");
      cv.setAttribute("aria-hidden", "true");
      paintCells(cv, p, y.year, 10, false);
      multi.append(h("figure", {}, cv, h("figcaption", {}, h("b", { text: y.year }), h("span", { text: plantSceneLine(y.scenes, y.first, y.last) }))));
    }
    kids.push(
      h("p", { class: "mp-verdict", text: plantVerdict(ys.length, view.best.length) }),
      // a set that is empty in some season gets no row (no "0 kvadrata" with blank numbers)
      ...(view.best.length ? [h("div", { class: "mpg-it" }, h("p", { class: "mpg-sub", text: plantBestLine(view.best.length, view.bestSide) }), yearRow(ys, view.bestMedian))] : []),
      ...(view.weak.length ? [h("div", { class: "mpg-it" }, h("p", { class: "mpg-sub o", text: plantWeakLine(view.weak.length, view.weakSide) }), yearRow(ys, view.weakMedian))] : []),
      h("div", { class: "mpg-it" }, h("p", { class: "mpg-sub n", text: PLANT_ALL }), yearRow(ys, view.median)),
      multi,
      h("p", { class: "mpg-cant" }, h("b", { text: "Ovo ne vidimo: " }), PLANT_CANT));
  }
  kids.push(kakoZnamo("mp-sezona"));
  panel.replaceChildren(...kids);
}
