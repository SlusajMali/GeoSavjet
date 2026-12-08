// Parcel outline on the Danas map: a read-only outline (showOutline) and the corner-tap editor (mountParcelEditor).
// Maths lives in analysis/polygon; this file only draws and listens.
import type { GeoJSONSource, Map as MapLibreMap, MapLayerMouseEvent, MapLayerTouchEvent } from "maplibre-gl";
import { isSimplePolygon, MAX_AREA_HA, MAX_CORNERS, MIN_CORNERS, polygonAreaHa, type Ring } from "../analysis/polygon";
import { h, prefersReducedMotion } from "./dom";
import { parcelFitZoom } from "../map/basemap";
import "./mp-outline.css";

export { isSimplePolygon, polygonAreaHa };

const BLUE = "#4CC3FF", AMBER = "#F6B04A", ZONES_FROM_HA = 0.5;
const ha = (n: number) => n.toFixed(1).replace(".", ",");
const empty = { type: "FeatureCollection" as const, features: [] };
const ready = (map: MapLibreMap, fn: () => void) => (map.loaded() || map.isStyleLoaded() ? fn() : void map.once("idle", fn)); // "load" fires once, and isStyleLoaded() is false again while tiles load: wait for the next idle

const ring = (p: Ring) => [...p, p[0]];
const shape = (p: Ring) => ({
  type: "FeatureCollection" as const,
  features: p.length >= 3 ? [{ type: "Feature" as const, properties: { k: "fill" }, geometry: { type: "Polygon" as const, coordinates: [ring(p)] } }] : [],
});

/** Saved outline: a soft fill and a white edge. Pass null to remove it. */
export function showOutline(map: MapLibreMap, polygon: Ring | null | undefined): void {
  ready(map, () => {
    const src = map.getSource("mp-outline") as GeoJSONSource | undefined;
    if (src) { src.setData(polygon ? shape(polygon) : empty); return; }
    if (!polygon) return;
    map.addSource("mp-outline", { type: "geojson", data: shape(polygon) });
    map.addLayer({ id: "mp-outline-fill", type: "fill", source: "mp-outline", paint: { "fill-color": BLUE, "fill-opacity": 0.18 } });
    map.addLayer({ id: "mp-outline-line", type: "line", source: "mp-outline", paint: { "line-color": "#fff", "line-width": 3 } });
  });
}

export interface EditorOpts {
  /** Where the editor panel is drawn. */
  panel: HTMLElement;
  initial?: Ring;
  /** Return false when the save did not go through; the editor stays open and says so. */
  onSave(p: Ring): boolean | void;
  onCancel(): void;
}

const OUTLINE_LAYERS = ["mp-outline-fill", "mp-outline-line"];
const EDIT_LAYERS = ["mpe-fill", "mpe-close", "mpe-line", "mpe-hit", "mpe-dot"];

/** `bar` is the phone copy of the counter and save button; the caller puts it as the last child of the step so it can stick to the screen bottom while the map is tapped. */
export function mountParcelEditor(map: MapLibreMap, opts: EditorOpts): { destroy(): void; bar: HTMLElement } {
  const pts: Ring = opts.initial ? opts.initial.map((c) => [c[0], c[1]] as [number, number]) : [];
  let closed = false, active = pts.length - 1, drag = -1, keep = false, dead = false;

  // ---- panel
  const count = h("p", { class: "mpo-count", attrs: { "aria-live": "polite" } });
  const segs = Array.from({ length: MAX_CORNERS }, () => h("span", { class: "mpo-seg" }));
  const area = h("p", { class: "mpo-fine", attrs: { "aria-live": "polite" } });
  const msg = h("p", { class: "mpo-msg", attrs: { role: "alert" } });
  const btn = (text: string, cls = "mpo-btn") => h("button", { class: cls, text, attrs: { type: "button" } });
  const save = btn("Sačuvaj granice", "mpo-save"), close = btn("Zatvori oblik"), undo = btn("Poništi zadnji ugao"), cancel = btn("Odustani");
  const count2 = h("p", { class: "mpo-count", attrs: { "aria-live": "polite" } });
  const segs2 = Array.from({ length: MAX_CORNERS }, () => h("span", { class: "mpo-seg" }));
  const msg2 = h("p", { class: "mpo-msg", attrs: { role: "alert" } });
  const save2 = btn("Sačuvaj granice", "mpo-save");
  const bar = h("div", { class: "mpo-bar" }, h("div", { class: "mpo-bar-l" }, count2, h("div", { class: "mpo-segs", attrs: { "aria-hidden": "true" } }, ...segs2), msg2), save2);
  const centre = h("div", { class: "mpo-centre", attrs: { "aria-hidden": "true" } });
  map.getContainer().append(centre); // shows where "Dodaj ugao u sredini karte" will drop the corner
  const mid = btn("Dodaj ugao u sredini karte", "mpo-link");
  const panel = h("div", { class: "mp-glass mp-panel mpo" },
    h("h3", { class: "mpo-label", text: "Uredi granice parcele" }),
    h("p", { class: "mpo-lead", text: "Dodirnite uglove parcele redom, kako idu oko međe. Ugao pomjerate prevlačenjem." }),
    count, h("div", { class: "mpo-segs", attrs: { "aria-hidden": "true" } }, ...segs), area, msg, save,
    h("div", { class: "mpo-row" }, close, undo, cancel), mid,
    h("p", { class: "mpo-fine", text: "Najmanje 3, najviše 12 uglova. Granica se čuva samo u ovom pregledaču. Podatke o vlasništvu provjerite u eKatastru Uprave za nekretnine." }));

  const problem = (): string => {
    if (pts.length < MIN_CORNERS) return "";
    if (!isSimplePolygon(pts)) return "Ivice se sijeku. Pomjerite ugao ili poništite zadnji.";
    if (polygonAreaHa(pts) > MAX_AREA_HA) return "Oblik je prevelik za jednu parcelu.";
    return "";
  };

  // ---- map layers
  const data = () => {
    const n = pts.length;
    return {
      type: "FeatureCollection" as const,
      features: [
        ...(n >= 3 && !problem() ? shape(pts).features : []),
        ...(n >= 2 ? [{ type: "Feature" as const, properties: { k: "line" }, geometry: { type: "LineString" as const, coordinates: closed && n >= 3 ? ring(pts) : pts } }] : []),
        ...(!closed && n >= 3 ? [{ type: "Feature" as const, properties: { k: "close" }, geometry: { type: "LineString" as const, coordinates: [pts[n - 1], pts[0]] } }] : []),
        ...pts.map((c, i) => ({ type: "Feature" as const, properties: { k: "pt", i, on: i === active }, geometry: { type: "Point" as const, coordinates: c } })),
      ],
    };
  };
  const paint = () => {
    const n = pts.length, bad = problem(), a = polygonAreaHa(pts);
    count.textContent = `${n} od najviše ${MAX_CORNERS} uglova`;
    count2.textContent = `${n} od ${MAX_CORNERS} uglova`;
    [...segs, ...segs2].forEach((s, i) => s.classList.toggle("on", i % MAX_CORNERS < n));
    area.textContent = n >= 3 && !bad ? `Površina oko ${ha(a)} ha${a >= ZONES_FROM_HA ? ", dovoljno za zone." : `, premalo za zone (od ${ha(ZONES_FROM_HA)} ha).`}` : "";
    if (!keep) msg.textContent = msg2.textContent = bad;
    save.disabled = save2.disabled = n < MIN_CORNERS || !!bad;
    close.disabled = n < MIN_CORNERS || !!bad || closed;
    undo.disabled = n === 0;
    mid.disabled = closed || n >= MAX_CORNERS;
    (map.getSource("mpe") as GeoJSONSource | undefined)?.setData(data());
  };

  const add = (c: [number, number]) => {
    if (closed || pts.length >= MAX_CORNERS) return;
    keep = false;
    pts.push(c); active = pts.length - 1; paint();
  };

  const hit = (e: { point: MapLayerMouseEvent["point"] }) => map.queryRenderedFeatures(e.point, { layers: ["mpe-hit"] })[0];
  const onClick = (e: MapLayerMouseEvent) => {
    const f = hit(e);
    if (f) { active = Number(f.properties?.i); paint(); return; }
    add([e.lngLat.lng, e.lngLat.lat]);
  };
  const down = (e: MapLayerMouseEvent | MapLayerTouchEvent) => {
    const f = hit(e);
    if (!f) return;
    drag = Number(f.properties?.i); active = drag;
    e.preventDefault();
    e.originalEvent.preventDefault(); // a finger on a handle must not scroll the page
    map.dragPan.disable();
  };
  const move = (e: MapLayerMouseEvent | MapLayerTouchEvent) => { if (drag >= 0) { e.originalEvent.preventDefault(); pts[drag] = [e.lngLat.lng, e.lngLat.lat]; keep = false; paint(); } };
  const up = () => { if (drag >= 0) { drag = -1; map.dragPan.enable(); } };
  const enter = () => { map.getCanvas().style.cursor = "grab"; };
  const leave = () => { map.getCanvas().style.cursor = "crosshair"; };

  const setup = () => {
    if (dead) return; // cancelled before the style loaded
    outlineVis("none"); // here, not at mount: on a map made for the editor the outline layers appear only at idle
    map.addSource("mpe", { type: "geojson", data: empty });
    const only = (k: string) => ["==", ["get", "k"], k] as never;
    map.addLayer({ id: "mpe-fill", type: "fill", source: "mpe", filter: only("fill"), paint: { "fill-color": BLUE, "fill-opacity": 0.2 } });
    map.addLayer({ id: "mpe-line", type: "line", source: "mpe", filter: only("line"), paint: { "line-color": "#fff", "line-width": 3 } });
    map.addLayer({ id: "mpe-close", type: "line", source: "mpe", filter: only("close"), paint: { "line-color": "#fff", "line-width": 2, "line-dasharray": [2, 2] } });
    // invisible larger circle: a finger is far wider than the 8 px handle
    map.addLayer({ id: "mpe-hit", type: "circle", source: "mpe", filter: only("pt"), paint: { "circle-radius": 22, "circle-opacity": 0 } });
    map.addLayer({ id: "mpe-dot", type: "circle", source: "mpe", filter: only("pt"), paint: {
      "circle-radius": 8, "circle-stroke-width": 3,
      "circle-color": ["case", ["get", "on"], AMBER, "#fff"], "circle-stroke-color": ["case", ["get", "on"], "#fff", BLUE],
    } });
    paint();
  };
  const outlineVis = (v: "none" | "visible") => { for (const id of OUTLINE_LAYERS) if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", v); };
  ready(map, setup);
  if (pts.length >= 2) {
    const xs = pts.map((c) => c[0]), ys = pts.map((c) => c[1]);
    map.fitBounds([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]], { padding: 80, maxZoom: parcelFitZoom(), duration: prefersReducedMotion() ? 0 : 400 });
  }

  const box = map.getContainer(), oldTouch = box.style.touchAction;
  box.style.touchAction = "none";
  const handlers = [map.dragPan, map.scrollZoom, map.touchZoomRotate, map.keyboard];
  handlers.forEach((x) => x.enable());
  map.touchZoomRotate.disableRotation();
  const oldMax = map.getMaxZoom();
  map.setMaxZoom(13); // the EOX imagery stops at z13
  map.getCanvas().style.cursor = "crosshair";
  map.on("click", onClick);
  for (const ev of ["mousedown", "touchstart"] as const) map.on(ev, "mpe-hit", down);
  map.on("mousemove", move); map.on("touchmove", move); map.on("mouseup", up); map.on("touchend", up);
  for (const ev of ["pointerup", "pointercancel", "touchcancel"]) window.addEventListener(ev, up); // release outside the canvas
  map.on("mouseenter", "mpe-hit", enter); map.on("mouseleave", "mpe-hit", leave);

  // ---- buttons
  const doSave = () => {
    if (problem() || pts.length < MIN_CORNERS) return;
    if (opts.onSave(pts.map((c) => [c[0], c[1]] as [number, number])) === false) { keep = true; msg.textContent = msg2.textContent = "Granice nisu sačuvane. Pregledač ne dozvoljava pamćenje."; }
  };
  save.addEventListener("click", doSave);
  save2.addEventListener("click", doSave);
  close.addEventListener("click", () => { closed = true; paint(); save.focus(); });
  undo.addEventListener("click", () => { pts.pop(); closed = false; active = pts.length - 1; keep = false; paint(); });
  mid.addEventListener("click", () => { const c = map.getCenter(); add([c.lng, c.lat]); });
  cancel.addEventListener("click", () => opts.onCancel());
  const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); opts.onCancel(); } };
  panel.addEventListener("keydown", key);
  map.getContainer().addEventListener("keydown", key);

  opts.panel.replaceChildren(panel);
  paint();

  return {
    bar,
    destroy() {
      bar.remove();
      dead = true; up();
      for (const ev of ["pointerup", "pointercancel", "touchcancel"]) window.removeEventListener(ev, up);
      box.style.touchAction = oldTouch;
      centre.remove();
      map.off("click", onClick);
      for (const ev of ["mousedown", "touchstart"] as const) map.off(ev, "mpe-hit", down);
      map.off("mousemove", move); map.off("touchmove", move); map.off("mouseup", up); map.off("touchend", up);
      map.off("mouseenter", "mpe-hit", enter); map.off("mouseleave", "mpe-hit", leave);
      map.getContainer().removeEventListener("keydown", key);
      for (const id of EDIT_LAYERS) if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource("mpe")) map.removeSource("mpe");
      outlineVis("visible");
      handlers.forEach((x) => x.disable());
      map.setMaxZoom(oldMax);
      map.getCanvas().style.cursor = "";
    },
  };
}
