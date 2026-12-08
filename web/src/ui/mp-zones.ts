// Moja parcela: the 20 m zone map on the Danas map and the Sezona step (green series, zone text, error states).
// Maths lives in analysis/cropstatus, text in explain/cropstatus; this file picks the state and draws it.
import type { Map as MapLibreMap } from "maplibre-gl";
import { againstLastYear, fullCells, seriesYears, STATUS_PARAMS, zoneSides, type Compass } from "../analysis/cropstatus";
import { polygonAreaHa } from "../analysis/polygon";
import { DROUGHT_LINE, SENTINEL_CREDIT, lastSceneLine, seasonHeadline, SEASON_NONE, SEASON_TITLE, SERIES_LEGEND, tooSmallState, ZONE_LABEL, ZONE_PANEL_TITLE, ZONE_STATES, ZONE_TITLE, zoneBody, zoneCaption, zoneHeadline } from "../explain/cropstatus";
import type { LatestScene, ParcelStatus } from "../map/cropstatus-feed";
import { h } from "./dom";
import { kakoZnamo } from "./kakoznamo";
import { foldMore } from "./mp-week";
import "./mp-zones.css";

type Ring = [number, number][];

/** Site colours: weaker = CTA orange, average = midnight, stronger = electric blue, blended smoothly. */
export const ZONE_RAMP = ["#FC734D", "#0B1822", "#4CC3FF"] as const;
export const ZONE_LEGEND = [ZONE_LABEL[1], ZONE_LABEL[2], ZONE_LABEL[3]] as const;

export type ZoneState = "zones" | "uniform" | "tooSmall" | "noScene" | "point";
/** What the status loader is doing for the open parcel. */
export type StatusState = { kind: "loading" } | { kind: "error"; code: "search" | "all-failed" } | { kind: "ok"; status: ParcelStatus };

/** The newest clear scene decides: no outline reads one pixel (point), a scene without enough clear pixels or zones is noScene. */
export function zoneState(s: ParcelStatus, hasPolygon = true): ZoneState {
  if (!hasPolygon) return "point";
  const z = s.latest?.zones.ndvi;
  if (!z) return "noScene";
  return z.tooSmall ? "tooSmall" : z.uniform ? "uniform" : "zones";
}

export interface ZoneView { state: ZoneState; scene: LatestScene | null; cls: Uint8Array | null; weak: Compass | null; strong: Compass | null }

/** zoneState plus the squares that really lie inside the outline; fewer than 12 of those is "tooSmall", only average ones is "uniform". */
export function zoneView(s: ParcelStatus, polygon: Ring | undefined): ZoneView {
  const scene = s.latest;
  const state = zoneState(s, !!polygon);
  const none = (st: ZoneState): ZoneView => ({ state: st, scene, cls: null, weak: null, strong: null });
  const z = scene?.zones.ndvi;
  if (state !== "zones" || !scene || !z || !polygon) return none(state);
  const cls = fullCells(z.cls, scene.width, scene.height, scene.bbox, polygon);
  const drawn = cls.reduce((n, c) => n + (c ? 1 : 0), 0);
  if (drawn < STATUS_PARAMS.MIN_ZONE_PIXELS) return none("tooSmall");
  const sides = zoneSides(cls, scene.width, scene.height);
  if (!sides.weakReal && !sides.strongReal) return none("uniform"); // differences this small are noise
  return { state, scene, cls, weak: sides.weak, strong: sides.strong };
}

/** Title and body of the state shown instead of the map, null while zones are drawn. */
export function stateText(st: StatusState, view: ZoneView | null, polygon: Ring | undefined): { title: string; body: string } | null {
  if (st.kind === "loading") return ZONE_STATES.loading;
  if (st.kind === "error") return st.code === "search" ? ZONE_STATES.search : ZONE_STATES.allFailed;
  if (!view || view.state === "zones") return null;
  if (view.state === "tooSmall") return tooSmallState(polygon ? polygonAreaHa(polygon) : 0, STATUS_PARAMS.MIN_ZONE_PIXELS * 0.04); // 20 m pixel = 0.04 ha
  if (view.state === "noScene") return view.scene ? ZONE_STATES.noValue : st.status.series.length ? ZONE_STATES.offSeason : ZONE_STATES.noScene;
  return ZONE_STATES[view.state];
}

// ---- map layer: the 20 m cells become one smooth colour field (bilinear between cell centres), clipped to the outline, shown as an image source
const MAX_CANVAS = 1600; // px per side
const RGB = ZONE_RAMP.map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)));
const mix = (a: number[], b: number[], t: number) => a.map((x, i) => x + (b[i] - x) * t);

/** RGBA pixels, `scale` px per cell. Colour = value of the 4 nearest cell centres (weaker -1, average 0, stronger +1) on the ramp; alpha 30 % at average up to 70 % at the ends; transparent where no cell is within one cell. */
export function zoneFieldPixels(cls: Uint8Array, w: number, hgt: number, scale: number): Uint8ClampedArray {
  const W = w * scale, H = hgt * scale, out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const fx = (x + 0.5) / scale - 0.5, fy = (y + 0.5) / scale - 0.5, x0 = Math.floor(fx), y0 = Math.floor(fy);
    let sum = 0, wt = 0;
    for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
      const cx = x0 + dx, cy = y0 + dy, k = cx >= 0 && cy >= 0 && cx < w && cy < hgt ? cls[cy * w + cx] : 0;
      if (!k) continue;
      const q = (dx ? fx - x0 : 1 - (fx - x0)) * (dy ? fy - y0 : 1 - (fy - y0));
      sum += q * (k - 2); wt += q;
    }
    if (wt <= 0) continue;
    const v = sum / wt, c = v < 0 ? mix(RGB[1], RGB[0], -v) : mix(RGB[1], RGB[2], v), o = (y * W + x) * 4;
    out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; out[o + 3] = Math.round(255 * (0.3 + 0.4 * Math.abs(v))); // average about 30 %, the ends about 70 %, so the land shows through
  }
  return out;
}

function fieldImage(cls: Uint8Array, w: number, hgt: number, bbox: [number, number, number, number], polygon: Ring): string {
  const S = Math.max(4, Math.min(16, Math.floor(MAX_CANVAS / Math.max(w, hgt)))), W = w * S, H = hgt * S;
  const raw = document.createElement("canvas");
  raw.width = W; raw.height = H;
  raw.getContext("2d")!.putImageData(new ImageData(zoneFieldPixels(cls, w, hgt, S) as Uint8ClampedArray<ArrayBuffer>, W, H), 0, 0);
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const g = cv.getContext("2d")!;
  g.beginPath();
  polygon.forEach(([lon, lat], i) => g[i ? "lineTo" : "moveTo"](((lon - bbox[0]) / (bbox[2] - bbox[0])) * W, ((bbox[3] - lat) / (bbox[3] - bbox[1])) * H));
  g.closePath();
  g.clip();
  g.filter = `blur(${S * 0.6}px)`; // rounds the one-cell steps between classes; Safari ignores it and keeps the bilinear field
  g.drawImage(raw, 0, 0);
  return cv.toDataURL("image/png");
}

const ready = (map: MapLibreMap, fn: () => void) => (map.loaded() || map.isStyleLoaded() ? fn() : void map.once("idle", fn)); // "load" fires once, and isStyleLoaded() is false again while tiles load: wait for the next idle

/** Draws or clears the zone layer on a parcel map; the point pin and the blue outline fill give way while squares are shown. */
export function setZoneLayer(map: MapLibreMap, frame: HTMLElement, view: ZoneView | null, polygon?: Ring): void {
  frame.classList.toggle("mpz-on", view?.state === "zones");
  ready(map, () => {
    if (map.getLayer("mp-zones")) map.removeLayer("mp-zones");
    if (map.getSource("mp-zones")) map.removeSource("mp-zones");
    const fill = map.getLayer("mp-outline-fill") ? "mp-outline-fill" : null;
    if (fill) map.setLayoutProperty(fill, "visibility", view?.state === "zones" ? "none" : "visible");
    if (view?.state !== "zones" || !view.scene || !view.cls || !polygon) return;
    const [w, s, e, n] = view.scene.bbox;
    map.addSource("mp-zones", { type: "image", url: fieldImage(view.cls, view.scene.width, view.scene.height, view.scene.bbox, polygon), coordinates: [[w, n], [e, n], [e, s], [w, s]] });
    map.addLayer({ id: "mp-zones", type: "raster", source: "mp-zones", paint: { "raster-fade-duration": 0, "raster-opacity": 1, "raster-resampling": "linear" } }, map.getLayer("mp-outline-line") ? "mp-outline-line" : undefined);
  });
}

export function legendEl(): HTMLElement {
  return h("div", { class: "mpz-legend", attrs: { hidden: "" } },
    h("p", { class: "mpz-legend-h", text: ZONE_TITLE }),
    h("span", { class: "mpz-ramp", attrs: { style: `background:linear-gradient(90deg,${ZONE_RAMP.join(",")})`, "aria-hidden": "true" } }),
    h("p", { class: "mpz-ends" }, h("span", { text: "slabije od prosjeka" }), h("span", { text: "jače od prosjeka" })));
}

/** Danas map caption: the zone sentence, or the one-line reason there is no zone map. */
export function captionText(st: StatusState, view: ZoneView | null, polygon: Ring | undefined): string {
  const t = stateText(st, view, polygon);
  if (t) return t.body;
  return view?.scene ? `${zoneCaption(view.scene.date, view.weak, view.strong)} ${SENTINEL_CREDIT(view.scene.date.slice(0, 4))}` : "";
}

// ---- Sezona
/** `map` is the live parcel map panel when it belongs in Sezona (the parcel has an outline and it is not being edited). */
export interface SezonaActions { retry(): void; map: HTMLElement | null; /** the filled "Gdje saditi" block (ui/mp-plant renderGdje; mp-plant imports this file) */ gdje: HTMLElement }

const NS = "http://www.w3.org/2000/svg";
const MONTHS = ["jan", "feb", "mar", "apr", "maj", "jun", "jul", "avg", "sep", "okt", "nov", "dec"];
const PAD = { l: 36, r: 40, t: 14, b: 28 };

function el(tag: string, attrs: Record<string, string | number>, ...kids: (SVGElement | string)[]): SVGElement {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  n.append(...kids);
  return n;
}

/** Line chart of the parcel NDVI median: last 12 months solid, the year before dashed on the same calendar. Gaps over 60 days break the line. */
export function seriesChart(status: ParcelStatus, today: Date, label: string, SVG_W = 560): SVGElement {
  const SVG_H = SVG_W < 400 ? 230 : 260; // a narrow chart keeps its text at real size instead of shrinking with the viewBox
  const { now, before } = seriesYears(status.series, today);
  const all = [...now, ...before].map((p) => p.v);
  const top = Math.max(0.8, Math.ceil(Math.max(...all, 0) * 5) / 5), iw = SVG_W - PAD.l - PAD.r, ih = SVG_H - PAD.t - PAD.b;
  const X = (age: number) => PAD.l + ((365 - age) / 365) * iw, Y = (v: number) => PAD.t + (1 - Math.max(0, Math.min(top, v)) / top) * ih; // bare soil or water can read below 0, the axis starts at 0
  const svg = el("svg", { viewBox: `0 0 ${SVG_W} ${SVG_H}`, class: "mpz-chart", role: "img", "aria-label": label });
  for (let v = 0; v <= top + 1e-9; v += 0.2) {
    svg.append(el("line", { x1: PAD.l, x2: SVG_W - PAD.r, y1: Y(v), y2: Y(v), class: "mpz-grid" }), el("text", { x: PAD.l - 8, y: Y(v) + 4, class: "mpz-tick", "text-anchor": "end" }, v.toFixed(1).replace(".", ",")));
  }
  for (let i = 0; i < 12; i += 2) { // a label at the first of every second month of the window
    const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 11 + i, 1));
    const age = (today.getTime() - d.getTime()) / 86_400_000;
    if (age >= 0 && age <= 365) svg.append(el("text", { x: X(age), y: SVG_H - 6, class: "mpz-tick", "text-anchor": "middle" }, MONTHS[d.getUTCMonth()]));
  }
  const path = (pts: { x: number; v: number }[], cls: string) => {
    const s = [...pts].sort((a, b) => b.x - a.x); // oldest first
    let d = "";
    s.forEach((p, i) => { d += `${i && s[i - 1].x - p.x <= 60 ? "L" : "M"}${X(p.x).toFixed(1)} ${Y(p.v).toFixed(1)} `; });
    if (d) svg.append(el("path", { d, class: cls }));
    // a point with no neighbour within 60 days draws no line, so it gets a dot
    s.forEach((p, i) => { if ((i === 0 || s[i - 1].x - p.x > 60) && (i === s.length - 1 || p.x - s[i + 1].x > 60)) svg.append(el("circle", { cx: X(p.x), cy: Y(p.v), r: 3, class: `mpz-dot ${cls.split(" ")[1]}` })); });
  };
  path(before, "mpz-line before");
  path(now, "mpz-line now");
  for (const p of now) svg.append(el("circle", { cx: X(p.x), cy: Y(p.v), r: 3, class: "mpz-dot" }));
  const last = [...now].sort((a, b) => a.x - b.x)[0];
  if (last) svg.append(el("text", { x: X(last.x) + 6, y: Y(last.v) - 10, class: "mpz-last", "text-anchor": "end" }, last.v.toFixed(2).replace(".", ",")));
  return svg;
}

/** One plain state message (loading, service down, info) with its actions; no mascot on this page. */
const stateNote = (kind: "load" | "dim" | "info", title: string, body = "", ...actions: HTMLElement[]) =>
  h("div", { class: `mpz-note n-${kind}`, attrs: kind === "load" ? { "aria-busy": "true" } : {} },
    ...(body ? [h("h4", { text: title }), h("p", { text: body })] : [h("p", { text: title })]), ...actions);

/** Fills #mp-sezona: lead (verdict, last scene, or the state) and the green series on the right, the live map full width,
 * then "Više" with the zone text and "Gdje saditi". The "point" note stays visible: it says why there are no zones. */
export function renderSezona(host: HTMLElement, st: StatusState, polygon: Ring | undefined, today: string, act: SezonaActions): void {
  const view = st.kind === "ok" ? zoneView(st.status, polygon) : null;
  const lead = h("div", { class: "mpa-lead" }, h("h3", { class: "mp-h", attrs: { id: "h-mp-sezona" }, text: SEASON_TITLE }));
  const side = h("div", { class: "mpa-side" });
  if (st.kind === "loading") lead.append(stateNote("load", ZONE_STATES.loading.title, ZONE_STATES.loading.body));
  else if (st.kind === "error") {
    const b = h("button", { class: "btn ghost", attrs: { type: "button" }, text: "Pokušaj ponovo" });
    b.addEventListener("click", act.retry);
    const t = st.code === "search" ? ZONE_STATES.search : ZONE_STATES.allFailed;
    lead.append(stateNote("dim", t.title, t.body, b));
  } else {
    const cmp = againstLastYear(st.status.series);
    if (!cmp) lead.append(h("p", { class: "mp-verdict", text: SEASON_NONE }));
    else {
      const head = seasonHeadline(cmp);
      lead.append(h("p", { class: "mp-verdict", text: head }), h("p", { class: "mp-fine", text: lastSceneLine(cmp.date, today) }));
      side.append(
        seriesChart(st.status, new Date(`${today}T12:00:00Z`), head, window.innerWidth <= 700 ? 320 : 560),
        h("p", { class: "mpz-keyrow" },
          h("span", { class: "mpz-k now", text: SERIES_LEGEND.now }), h("span", { class: "mpz-k before", text: SERIES_LEGEND.before })));
      if (st.status.drought) lead.append(h("p", { class: "mp-fine", text: DROUGHT_LINE }));
    }
    if (view?.state === "point") lead.append(stateNote("info", ZONE_STATES.point.title, ZONE_STATES.point.body));
  }

  // the fold: zone text, or why there is none, then "Gdje saditi"
  const zone = h("div", { class: "mpa-zone" }, h("h4", { class: "mpa-sub", text: ZONE_PANEL_TITLE }));
  const t = stateText(st, view, polygon);
  if (t) zone.append(stateNote(st.kind === "loading" ? "load" : st.kind === "error" || view?.state === "noScene" ? "dim" : "info", t.title, t.body));
  else if (view?.scene) zone.append(h("p", { class: "mp-verdict", text: zoneHeadline(view.weak, view.strong) }), h("p", { class: "mp-it-body", text: zoneBody(view.weak) }));

  host.removeAttribute("aria-busy");
  host.replaceChildren(h("div", { class: "mp-glass mp-panel mpa mp-season" },
    h("div", { class: "mpa-row" }, lead, side),
    ...(act.map ? [act.map] : []),
    h("div", { class: "mpa-foot" }, foldMore(host, "Više: gdje saditi po sezonama i zone unutar parcele", zone, act.gdje), kakoZnamo("mp-sezona"))));
}
