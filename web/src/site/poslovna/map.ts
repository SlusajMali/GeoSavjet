// The MapLibre map of the Poslovna lokacija tool. No basemap tiles: every layer is drawn by us on a dark background.
import "maplibre-gl/dist/maplibre-gl.css";
import "../../map/worker";
import { cellToBoundary } from "h3-js";
import { Map as MapLibreMap, Marker, NavigationControl, Popup, type GeoJSONSource, type GeoJSONSourceSpecification } from "maplibre-gl";
import type { Boundaries, MuniFeature } from "../../data/extras";
import { MAP_TEXT } from "../../map/basemap";
import { LAYER_SINGULAR } from "../../explain/location-tool";
import type { Points, Roads } from "./data";
import { RAMP, circleRing } from "./model";

export const COLOUR = { night: "#02070A", night2: "#0B1822", blue: "#0297DE", melon: "#FC734D", ink: "#E8EEF3", muted: "#B9C6CF", green: "#5BD18B" };
const MNE_BOUNDS: [number, number, number, number] = [18.4, 41.8, 20.4, 43.6];
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const easeOut = (t: number) => 1 - Math.pow(1 - t, 4);

export interface HexItem {
  id: string;
  /** shown value (score, demand, competition 0..100, or people) */
  v: number;
  /** colour class 0..4 */
  b: number;
}

export interface MapHandlers {
  onHex(id: string): void;
  onMuni(slug: string): void;
  onHover(h: { id: string; v: number } | null): void;
}

const ringCache = new Map<string, number[][]>();
function ringOf(id: string): number[][] {
  let r = ringCache.get(id);
  if (!r) {
    r = cellToBoundary(id, true) as number[][];
    ringCache.set(id, r);
  }
  return r;
}

function bboxOf(f: MuniFeature): [number, number, number, number] {
  let a = 180, b = 90, c = -180, d = -90;
  const walk = (x: unknown): void => {
    const arr = x as unknown[];
    if (typeof arr[0] === "number") {
      const [lon, lat] = arr as number[];
      if (lon < a) a = lon;
      if (lon > c) c = lon;
      if (lat < b) b = lat;
      if (lat > d) d = lat;
    } else arr.forEach(walk);
  };
  walk(f.geometry.coordinates);
  return [a, b, c, d];
}

const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

export class HexMap {
  readonly map: MapLibreMap;
  readonly ready: Promise<void>;
  private pins: Marker[] = [];
  private popup: Popup | null = null;
  private hovered: string | null = null;

  constructor(container: HTMLElement, private boundaries: Boundaries, private h: MapHandlers) {
    this.map = new MapLibreMap({
      container,
      style: { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": COLOUR.night } }] },
      bounds: MNE_BOUNDS,
      fitBoundsOptions: { padding: 24 },
      cooperativeGestures: true,
      locale: MAP_TEXT,
      dragRotate: false,
      pitchWithRotate: false,
      attributionControl: false,
      maxZoom: 17,
      minZoom: 6,
    });
    this.map.touchZoomRotate.disableRotation();
    this.map.addControl(new NavigationControl({ showCompass: false }), "top-right");
    new ResizeObserver(() => this.map.resize()).observe(container);
    this.ready = new Promise((res) => this.map.on("load", () => { this.build(); res(); }));
  }

  private build() {
    const m = this.map;
    m.addSource("muni", { type: "geojson", data: this.boundaries as unknown as GeoJSONSourceSpecification["data"] });
    m.addSource("hex", { type: "geojson", data: EMPTY });
    m.addSource("roads", { type: "geojson", data: EMPTY });
    m.addSource("poi", { type: "geojson", data: EMPTY });
    m.addSource("catch", { type: "geojson", data: EMPTY });

    m.addLayer({ id: "muni-fill", type: "fill", source: "muni", paint: { "fill-color": COLOUR.night2, "fill-opacity": 0.95 } });
    m.addLayer({
      id: "hex-fill", type: "fill", source: "hex",
      paint: {
        "fill-color": ["match", ["get", "b"], 0, RAMP[0], 1, RAMP[1], 2, RAMP[2], 3, RAMP[3], RAMP[4]],
        "fill-opacity": ["match", ["get", "b"], 0, 0.62, 0.9],
        "fill-outline-color": "rgba(2,7,10,0.45)",
      },
    });
    m.addLayer({
      id: "roads", type: "line", source: "roads", layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": COLOUR.ink,
        "line-opacity": 0.42,
        "line-width": ["interpolate", ["linear"], ["zoom"], 7, ["match", ["get", "c"], "motorway", 1.2, "trunk", 1.2, "primary", 0.7, 0.3], 14, ["match", ["get", "c"], "motorway", 4, "trunk", 4, "primary", 3, "secondary", 2.2, 1.4]],
      },
    });
    m.addLayer({ id: "muni-line", type: "line", source: "muni", paint: { "line-color": COLOUR.blue, "line-opacity": 0.55, "line-width": 1 } });
    m.addLayer({ id: "muni-focus", type: "line", source: "muni", filter: ["==", ["get", "slug"], ""], paint: { "line-color": COLOUR.blue, "line-width": 2.6 } });
    m.addLayer({ id: "hex-sel", type: "line", source: "hex", filter: ["==", ["get", "id"], ""], paint: { "line-color": COLOUR.melon, "line-width": 3 } });
    m.addLayer({ id: "catch", type: "line", source: "catch", paint: { "line-color": COLOUR.melon, "line-width": 2, "line-dasharray": [2, 2] } });
    m.addLayer({
      id: "poi", type: "circle", source: "poi", filter: ["in", ["get", "cat"], ["literal", []]],
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 7, 1.6, 12, 3.4, 16, 6.5],
        "circle-color": COLOUR.ink,
        "circle-stroke-color": COLOUR.night,
        "circle-stroke-width": 1,
      },
    });

    m.on("click", (e) => {
      const poi = m.queryRenderedFeatures(e.point, { layers: ["poi"] })[0];
      if (poi) return this.showPoint(poi);
      this.popup?.remove();
      const hex = m.queryRenderedFeatures(e.point, { layers: ["hex-fill"] })[0];
      if (hex) return this.h.onHex(String(hex.properties?.id));
      const mu = m.queryRenderedFeatures(e.point, { layers: ["muni-fill"] })[0];
      if (mu) this.h.onMuni(String(mu.properties?.slug));
    });
    let queued = false;
    m.on("mousemove", (e) => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        const poi = m.queryRenderedFeatures(e.point, { layers: ["poi"] })[0];
        const hex = poi ? undefined : m.queryRenderedFeatures(e.point, { layers: ["hex-fill"] })[0];
        m.getCanvas().style.cursor = poi || hex ? "pointer" : "";
        const id = hex ? String(hex.properties?.id) : null;
        if (id === this.hovered) return;
        this.hovered = id;
        this.h.onHover(hex ? { id: id!, v: Number(hex.properties?.v) } : null);
      });
    });
    m.on("mouseout", () => { this.hovered = null; this.h.onHover(null); });
  }

  private showPoint(f: GeoJSON.Feature) {
    const p = f.properties ?? {};
    const coords = (f.geometry as GeoJSON.Point).coordinates as [number, number];
    const box = document.createElement("div");
    const kind = document.createElement("span");
    kind.className = "mono";
    kind.textContent = LAYER_SINGULAR[String(p.cat)] ?? String(p.cat);
    const name = document.createElement("b");
    name.textContent = p.name ? String(p.name) : "Bez upisanog imena";
    const src = document.createElement("span");
    src.className = "mono dim";
    src.textContent = "stvarni podaci, OpenStreetMap";
    box.append(kind, name, src);
    this.popup?.remove();
    this.popup = new Popup({ className: "pl-pop", closeButton: true, maxWidth: "280px", offset: 10 }).setLngLat(coords).setDOMContent(box).addTo(this.map);
  }

  setHexes(items: HexItem[]) {
    const features = items.map((it) => ({ type: "Feature" as const, properties: { id: it.id, v: it.v, b: it.b }, geometry: { type: "Polygon" as const, coordinates: [ringOf(it.id)] } }));
    (this.map.getSource("hex") as GeoJSONSource).setData({ type: "FeatureCollection", features });
  }

  setPoints(p: Points) {
    const features: GeoJSON.Feature[] = [];
    for (const cat of p.categories) for (const [lon, lat, name] of p.points[cat] ?? []) features.push({ type: "Feature", properties: { cat, name }, geometry: { type: "Point", coordinates: [lon, lat] } });
    (this.map.getSource("poi") as GeoJSONSource).setData({ type: "FeatureCollection", features });
  }

  /** Which categories are drawn, and which role colours them: competitors cantaloupe, attractors ink, the rest green. */
  setPointStyle(active: string[], competitors: string[], attractors: string[]) {
    const m = this.map;
    m.setFilter("poi", ["in", ["get", "cat"], ["literal", active]]);
    const lit = (a: string[]) => ["literal", a.length ? a : ["__none__"]];
    m.setPaintProperty("poi", "circle-color", ["case", ["in", ["get", "cat"], lit(competitors)], COLOUR.melon, ["in", ["get", "cat"], lit(attractors)], COLOUR.ink, COLOUR.green] as never);
  }

  setRoads(r: Roads) {
    const features: GeoJSON.Feature[] = [];
    for (const c of r.classes) for (const line of r.lines[c] ?? []) features.push({ type: "Feature", properties: { c }, geometry: { type: "LineString", coordinates: line } });
    (this.map.getSource("roads") as GeoJSONSource).setData({ type: "FeatureCollection", features });
  }

  setRoadsVisible(on: boolean) {
    this.map.setLayoutProperty("roads", "visibility", on ? "visible" : "none");
  }

  /** Highlight one opština (outline and fill) or none. */
  focusMunicipality(slug: string | null) {
    const m = this.map;
    m.setFilter("muni-focus", ["==", ["get", "slug"], slug ?? ""]);
    m.setPaintProperty("muni-fill", "fill-color", slug ? ["case", ["==", ["get", "slug"], slug], "#0E2231", "#07121A"] : COLOUR.night2);
  }

  /** [west, south, east, north] of one opština, or of the whole country. */
  municipalityBox(slug: string | null): [number, number, number, number] {
    const f = slug ? this.boundaries.features.find((x) => x.properties.slug === slug) : null;
    return f ? bboxOf(f) : MNE_BOUNDS;
  }

  /** `leftPx` keeps the box clear of the overlay panels on the left. */
  fitBox(box: [number, number, number, number], leftPx = 40) {
    this.map.fitBounds(box, { padding: { top: 56, bottom: 56, left: leftPx, right: 40 }, duration: reduced() ? 0 : 1100, easing: easeOut, maxZoom: 15 });
  }

  select(id: string | null, circle: { lon: number; lat: number; r: number } | null) {
    this.map.setFilter("hex-sel", ["==", ["get", "id"], id ?? ""]);
    const src = this.map.getSource("catch") as GeoJSONSource;
    src.setData(circle ? { type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [circleRing(circle.lon, circle.lat, circle.r)] } }] } : EMPTY);
  }

  setPins(places: Array<{ lon: number; lat: number; rank: number }>, onClick: (rank: number) => void) {
    this.pins.forEach((p) => p.remove());
    this.pins = places.map((p) => {
      const el = document.createElement("button");
      el.className = "pl-pin";
      el.type = "button";
      el.textContent = String(p.rank);
      el.setAttribute("aria-label", `Mjesto ${p.rank}, otvori objašnjenje`);
      el.addEventListener("click", (ev) => { ev.stopPropagation(); onClick(p.rank); });
      return new Marker({ element: el }).setLngLat([p.lon, p.lat]).addTo(this.map);
    });
  }

  /** Zoom in on a place. `sheetPx` is the width of the explanation panel on the right, so the place is not hidden behind it. */
  flyTo(lon: number, lat: number, minZoom: number, sheetPx = 0) {
    this.map.easeTo({ center: [lon, lat], zoom: Math.max(this.map.getZoom(), minZoom), offset: [-sheetPx / 2, 0], duration: reduced() ? 0 : 700, easing: easeOut });
  }

  /** Pan only when the place sits under the panel on the right. */
  reveal(lon: number, lat: number, sheetPx: number) {
    if (sheetPx <= 0) return;
    const w = this.map.getContainer().clientWidth;
    if (this.map.project([lon, lat]).x > w - sheetPx - 24) this.map.easeTo({ center: [lon, lat], offset: [-sheetPx / 2, 0], duration: reduced() ? 0 : 500, easing: easeOut });
  }
}
