// The MapLibre map of the Voda page: optional basemap tiles underneath (basemap.ts), our own layers on top. Everything of ours
// (municipality borders, lakes, sea strips, rivers) is drawn from our own files, so it still works when no tile host answers.
import "maplibre-gl/dist/maplibre-gl.css";
import "../../map/worker";
import { Map as MapLibreMap, Marker, type GeoJSONSource, type LngLatBoundsLike } from "maplibre-gl";
import type { Boundaries, MuniFeature } from "../../data/extras";
import { MAP_TEXT } from "../../map/basemap";
import { addBasemap, GROUND, SATELLITE_FIRST, type Basemap, type BasemapState } from "./basemap";
import { waterSrc, type Body, type OccurrenceMeta } from "./data";
import { STANDING_COLOUR, type Standing } from "./model";
import { BATH_COLOUR, type OfficialPoint, type QPoint } from "./official";

/** Palette of the water page: black, light blue, deep teal, cyan, off-white. Orange only marks the selection. */
export const COLOUR = { night: "#02070A", night2: "#0B1822", land: GROUND, light: "#0099FF", teal: "#0A6BB5", cyan: "#66C2FF", off: "#FDFDFE", melon: "#FC734D", muted: "#B9C6CF" };
export const MNE_ARR: [number, number, number, number] = [18.4, 41.8, 20.4, 43.6];
/** padding of the first view; preloadSatellite uses the same number */
export const FIRST_PAD = 30;
const MNE_BOUNDS: LngLatBoundsLike = MNE_ARR;
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Layer switches and the map layers each one owns. */
export type LayerKey = "flood" | "monitored" | "bodies" | "reservoirs" | "rivers" | "streams" | "wetlands" | "hydro" | "occurrence";
const GROUP: Record<LayerKey, string[]> = {
  flood: ["flood-fill", "flood-line"],
  monitored: ["mon-fill", "mon-line", "mon-sel", "mon-pt", "mon-pt-sel", "rivers-mon"],
  bodies: ["body-fill", "body-line"],
  reservoirs: ["res-fill", "res-line"],
  rivers: ["rivers", "rivers-hl"],
  streams: ["streams"],
  wetlands: ["wet-fill", "wet-line"],
  hydro: ["hydro"],
  occurrence: ["occ"],
};
const BY_MUNI = ["body-fill", "body-line", "res-fill", "res-line", "rivers", "streams", "wet-fill", "wet-line", "hydro"];

export interface MapHandlers {
  onBody(id: string): void;
  onRiver(name: string): void;
  onMuni(slug: string): void;
  onPoint(kind: "kup" | "hid", id: string): void;
}
export interface BodyColour { standing: Standing; text: string }

function ringArea(r: number[][]): number {
  let a = 0;
  for (let i = 0; i < r.length - 1; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1];
  return a / 2;
}
function centroid(f: MuniFeature): [number, number] {
  const polys = (f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates) as number[][][][];
  let best = polys[0][0], ba = 0;
  for (const p of polys) {
    const a = Math.abs(ringArea(p[0]));
    if (a > ba) { ba = a; best = p[0]; }
  }
  const A = ringArea(best);
  let cx = 0, cy = 0;
  for (let i = 0; i < best.length - 1; i++) {
    const k = best[i][0] * best[i + 1][1] - best[i + 1][0] * best[i][1];
    cx += (best[i][0] + best[i + 1][0]) * k;
    cy += (best[i][1] + best[i + 1][1]) * k;
  }
  return [cx / (6 * A), cy / (6 * A)];
}
export function bboxOf(f: MuniFeature): [number, number, number, number] {
  let a = 180, b = 90, c = -180, d = -90;
  const walk = (x: unknown): void => {
    const arr = x as unknown[];
    if (typeof arr[0] === "number") {
      const [lon, lat] = arr as number[];
      a = Math.min(a, lon); c = Math.max(c, lon); b = Math.min(b, lat); d = Math.max(d, lat);
    } else arr.forEach(walk);
  };
  walk(f.geometry.coordinates);
  return [a, b, c, d];
}
// the sea strips are MultiPolygons although the type says Polygon: take the outer ring of every part, or fitBounds gets NaN
function polyBox(g: GeoJSON.Polygon | GeoJSON.MultiPolygon): [number, number, number, number] | null {
  let a = 180, b = 90, c = -180, d = -90;
  const rings = g.type === "MultiPolygon" ? g.coordinates.map((p) => p[0] ?? []) : [g.coordinates[0] ?? []];
  for (const ring of rings) for (const [lon, lat] of ring) {
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
    a = Math.min(a, lon); c = Math.max(c, lon); b = Math.min(b, lat); d = Math.max(d, lat);
  }
  return a <= c && b <= d ? [a, b, c, d] : null;
}
const standingExpr = ["match", ["get", "s"], "znatno_nize", STANDING_COLOUR.znatno_nize, "nize", STANDING_COLOUR.nize, "uobicajeno", STANDING_COLOUR.uobicajeno, "vise", STANDING_COLOUR.vise, "znatno_vise", STANDING_COLOUR.znatno_vise, STANDING_COLOUR.nema_poredenja] as unknown as string;

export class WaterMap {
  readonly map: MapLibreMap;
  readonly ready: Promise<void>;
  basemap: Basemap | null = null;
  private muniMarkers: { el: HTMLElement; slug: string }[] = [];
  private bodyMarkers = new Map<string, HTMLElement>();
  private tip = document.createElement("div");
  private pin: Marker | null = null;
  private polys = new globalThis.Map<string, Body>();
  private muni = "";
  private sel = "";
  private tips = new globalThis.Map<string, string>();
  /** free space (px) the page panels take on the left and at the bottom of the map when they float over it */
  pad = { left: 24, bottom: 40, top: 48, right: 48 };

  constructor(
    private container: HTMLElement,
    private boundaries: Boundaries,
    private bodies: Body[],
    private occ: OccurrenceMeta,
    private h: MapHandlers,
    onBasemap: (s: BasemapState) => void,
  ) {
    this.map = new MapLibreMap({
      container,
      style: { version: 8, sources: {}, layers: [] },
      bounds: MNE_BOUNDS,
      fitBoundsOptions: { padding: FIRST_PAD },
      cooperativeGestures: true,
      locale: MAP_TEXT,
      dragRotate: false,
      pitchWithRotate: false,
      attributionControl: false,
      maxZoom: 15,
      minZoom: 6.2,
    });
    this.map.touchZoomRotate.disableRotation();
    new ResizeObserver(() => this.map.resize()).observe(container);
    this.tip.className = "mtip";
    this.tip.hidden = true;
    container.append(this.tip);
    for (const b of bodies) this.polys.set(b.id, b);
    // the map stays invisible until its satellite picture is in (or failed, or 4 s passed), so it never flashes a bare dark map first
    if (SATELLITE_FIRST) {
      container.classList.add("pre");
      window.setTimeout(() => this.reveal(), 4000);
    }
    this.ready = new Promise((res) => this.map.on("load", () => {
      this.basemap = addBasemap(this.map, (s) => { this.vecState = s; this.groundFor(); onBasemap(s); if (s === "failed" && !this.basemap?.satellite) this.reveal(); }, this.wantSat, (ok) => {
        this.satOk = ok;
        this.groundFor();
        this.reveal();
      });
      this.build();
      if (this.basemap.state === "failed") this.reveal();
      res();
    }));
  }

  private vecState: BasemapState = "loading";
  private satOk = false;
  private wantSat = SATELLITE_FIRST;
  private reveal() {
    if (!this.container.classList.contains("pre")) return;
    // two frames: the loaded tiles are painted before the fade starts
    requestAnimationFrame(() => requestAnimationFrame(() => this.container.classList.remove("pre")));
  }

  /** with tiles the municipality fill is nearly clear (tiles show through), without tiles it is the solid dark ground */
  private groundFor() {
    const tiles = this.vecState === "ok" || (!!this.basemap?.satellite && this.satOk);
    if (this.map.getLayer("muni-fill")) this.map.setPaintProperty("muni-fill", "fill-opacity", tiles ? 0.012 : 0.55);
  }

  /** switch the base picture; keeps the ground fill in step (a switch made before the map has loaded is applied on load) */
  setSatellite(on: boolean) {
    this.wantSat = on;
    this.basemap?.setSatellite(on);
    this.groundFor();
    this.reveal();
  }
  get satellite(): boolean { return this.basemap?.satellite ?? this.wantSat; }

  private bodyFeatures(c?: Map<string, BodyColour>): GeoJSON.FeatureCollection {
    return {
      type: "FeatureCollection",
      features: this.bodies.filter((b) => b.geometry).map((b) => ({ type: "Feature", properties: { id: b.id, t: b.type, label: b.label, s: c?.get(b.id)?.standing ?? "nema_poredenja" }, geometry: b.geometry! })),
    };
  }
  private pointFeatures(c?: Map<string, BodyColour>): GeoJSON.FeatureCollection {
    return {
      type: "FeatureCollection",
      features: this.bodies.filter((b) => b.type === "lake").map((b) => ({ type: "Feature", properties: { id: b.id, label: b.label, s: c?.get(b.id)?.standing ?? "nema_poredenja" }, geometry: { type: "Point", coordinates: b.centre } })),
    };
  }

  private build() {
    const m = this.map;
    const [w, s, e, n] = this.occ.bounds;
    m.addSource("muni", { type: "geojson", data: this.boundaries as unknown as GeoJSON.FeatureCollection });
    m.addSource("occ", { type: "image", url: waterSrc("occurrence.png"), coordinates: [[w, n], [e, n], [e, s], [w, s]] });
    for (const [id, file] of [["wet", "wetlands.json"], ["bodies", "bodies.json"], ["streams", "streams.json"], ["rivers", "rivers.json"], ["hydro", "hydro.json"]] as const) {
      m.addSource(id, { type: "geojson", data: waterSrc(file), tolerance: 0.6 });
    }
    m.addSource("mon", { type: "geojson", data: this.bodyFeatures() });
    m.addSource("monpts", { type: "geojson", data: this.pointFeatures() });

    m.addLayer({ id: "muni-fill", type: "fill", source: "muni", paint: { "fill-color": COLOUR.land, "fill-opacity": 0.55 } });
    m.addLayer({ id: "occ", type: "raster", source: "occ", paint: { "raster-opacity": 0.8, "raster-fade-duration": 0 } });
    m.addLayer({ id: "wet-fill", type: "fill", source: "wet", paint: { "fill-color": COLOUR.teal, "fill-opacity": 0.3 } });
    m.addLayer({ id: "wet-line", type: "line", source: "wet", paint: { "line-color": COLOUR.teal, "line-opacity": 0.85, "line-width": 1, "line-dasharray": [2, 2] } });
    m.addLayer({ id: "body-fill", type: "fill", source: "bodies", filter: ["!=", ["get", "k"], "akumulacija"], paint: { "fill-color": COLOUR.teal, "fill-opacity": 0.5 } });
    m.addLayer({ id: "body-line", type: "line", source: "bodies", filter: ["!=", ["get", "k"], "akumulacija"], paint: { "line-color": COLOUR.light, "line-opacity": 0.7, "line-width": 0.8 } });
    m.addLayer({ id: "res-fill", type: "fill", source: "bodies", filter: ["==", ["get", "k"], "akumulacija"], paint: { "fill-color": COLOUR.light, "fill-opacity": 0.45 } });
    m.addLayer({ id: "res-line", type: "line", source: "bodies", filter: ["==", ["get", "k"], "akumulacija"], paint: { "line-color": COLOUR.cyan, "line-width": 1.3 } });
    m.addLayer({
      id: "streams", type: "line", source: "streams", minzoom: 8.2,
      paint: { "line-color": COLOUR.teal, "line-opacity": ["interpolate", ["linear"], ["zoom"], 8.2, 0.5, 11, 0.9], "line-width": ["interpolate", ["linear"], ["zoom"], 8.2, 0.4, 12, 1.4] },
    });
    m.addLayer({
      id: "hydro", type: "line", source: "hydro", layout: { "line-cap": "round" },
      paint: { "line-color": COLOUR.cyan, "line-opacity": 0.85, "line-width": ["interpolate", ["linear"], ["get", "q"], 0.3, 0.6, 5, 1.6, 50, 3.4, 300, 6] },
    });
    m.addLayer({
      id: "rivers", type: "line", source: "rivers", layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": COLOUR.light, "line-opacity": 0.95, "line-width": ["interpolate", ["linear"], ["zoom"], 6.5, 0.9, 10, 1.9, 14, 4] },
    });
    // rivers with a satellite series are drawn thicker and coloured by their standing
    m.addLayer({
      id: "rivers-mon", type: "line", source: "rivers", filter: ["in", ["get", "n"], ["literal", [""]]], layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": COLOUR.light, "line-width": ["interpolate", ["linear"], ["zoom"], 6.5, 2.4, 10, 3.8, 14, 7] },
    });
    m.addLayer({
      id: "rivers-hl", type: "line", source: "rivers", filter: ["==", ["get", "n"], ""], layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": COLOUR.melon, "line-width": ["interpolate", ["linear"], ["zoom"], 6.5, 3, 10, 4.6, 14, 8] },
    });
    m.addLayer({ id: "mon-fill", type: "fill", source: "mon", paint: { "fill-color": standingExpr, "fill-opacity": ["case", ["==", ["get", "s"], "nema_poredenja"], 0.3, ["==", ["get", "t"], "sea"], 0.5, 0.78] } });
    m.addLayer({ id: "mon-line", type: "line", source: "mon", paint: { "line-color": ["case", ["==", ["get", "s"], "nema_poredenja"], COLOUR.muted, COLOUR.night], "line-width": 1.2 } });
    m.addLayer({ id: "mon-sel", type: "line", source: "mon", filter: ["==", ["get", "id"], ""], paint: { "line-color": COLOUR.melon, "line-width": 3 } });
    // small lakes are invisible at country zoom, so each gets a dot that fades out once the polygon is big enough
    m.addLayer({
      id: "mon-pt", type: "circle", source: "monpts",
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 6.5, 5, 10, 7, 12, 8], "circle-color": standingExpr,
        "circle-opacity": ["interpolate", ["linear"], ["zoom"], 10.2, 1, 11.6, 0],
        "circle-stroke-color": ["case", ["==", ["get", "s"], "nema_poredenja"], COLOUR.muted, COLOUR.night], "circle-stroke-width": 1.4,
        "circle-stroke-opacity": ["interpolate", ["linear"], ["zoom"], 10.2, 1, 11.6, 0],
      },
    });
    m.addLayer({
      id: "mon-pt-sel", type: "circle", source: "monpts", filter: ["==", ["get", "id"], ""],
      paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 6.5, 9, 10, 12, 12, 13], "circle-color": "rgba(0,0,0,0)", "circle-stroke-color": COLOUR.melon, "circle-stroke-width": 2.6, "circle-stroke-opacity": ["interpolate", ["linear"], ["zoom"], 10.2, 1, 11.6, 0] },
    });
    // official measuring points of the chosen water: ZHMS lab sites (white squares drawn as rings), live stations (cyan), beaches (class ramp)
    m.addSource("off", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    m.addLayer({
      id: "off-pt", type: "circle", source: "off",
      paint: {
        "circle-radius": ["match", ["get", "k"], "kup", ["interpolate", ["linear"], ["zoom"], 8, 3.5, 12, 6], "lab", 6, 5],
        "circle-color": ["match", ["get", "k"], "kup", ["get", "c"], "lab", COLOUR.night, COLOUR.cyan],
        "circle-stroke-color": ["match", ["get", "k"], "lab", COLOUR.off, "hidro", COLOUR.night, COLOUR.off],
        "circle-stroke-width": ["match", ["get", "k"], "lab", 2.4, 1.2],
      },
    });
    // flood-risk zones of the ministry (HQ500 widest, HQ10 narrowest), off until the page switches them on
    m.addSource("flood", { type: "geojson", data: waterSrc("flood.json"), tolerance: 0.4 });
    const hq = (a: number, b: number, c: number) => ["match", ["get", "s"], "HQ10", a, "HQ100", b, c] as never;
    m.addLayer({ id: "flood-fill", type: "fill", source: "flood", layout: { visibility: "none" }, paint: { "fill-color": COLOUR.cyan, "fill-opacity": hq(0.55, 0.35, 0.2) } });
    m.addLayer({ id: "flood-line", type: "line", source: "flood", layout: { visibility: "none" }, paint: { "line-color": COLOUR.cyan, "line-width": 1, "line-dasharray": [3, 2], "line-opacity": hq(1, 0.8, 0.6) } });
    // the two questions: every beach (class ramp) and every ZHMS gauge (ring); the page switches one kind on at a time
    m.addSource("pts", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    m.addLayer({
      id: "pts-kup", type: "circle", source: "pts", filter: ["==", ["get", "k"], "kup"],
      paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 6.5, 4.5, 10, 7, 13, 10], "circle-color": ["get", "c"], "circle-stroke-color": COLOUR.off, "circle-stroke-width": 1.4 },
    });
    m.addLayer({
      id: "pts-hid", type: "circle", source: "pts", filter: ["==", ["get", "k"], "hid"], layout: { visibility: "none" },
      paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 6.5, 6, 10, 8, 13, 10], "circle-color": COLOUR.cyan, "circle-stroke-color": COLOUR.night, "circle-stroke-width": 2 },
    });
    m.addLayer({
      id: "pts-sel", type: "circle", source: "pts", filter: ["==", ["get", "key"], ""],
      paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 6.5, 9, 10, 12, 13, 15], "circle-color": "rgba(0,0,0,0)", "circle-stroke-color": COLOUR.melon, "circle-stroke-width": 2.8 },
    });
    m.addLayer({ id: "muni-dim", type: "fill", source: "muni", filter: ["==", ["get", "slug"], "~none~"], paint: { "fill-color": COLOUR.night, "fill-opacity": 0.72 } });
    m.addLayer({ id: "muni-line", type: "line", source: "muni", paint: { "line-color": COLOUR.light, "line-opacity": 0.45, "line-width": 1 } });
    m.addLayer({ id: "muni-focus", type: "line", source: "muni", filter: ["==", ["get", "slug"], ""], paint: { "line-color": COLOUR.cyan, "line-width": 2.4 } });
    this.addLabels();
    this.wire();
  }

  private addLabels() {
    const m = this.map;
    for (const f of this.boundaries.features) {
      const el = document.createElement("div");
      el.className = "mlab muni";
      el.textContent = f.properties.name;
      new Marker({ element: el, anchor: "center" }).setLngLat(centroid(f)).addTo(m);
      this.muniMarkers.push({ el, slug: f.properties.slug });
    }
    for (const b of this.bodies) {
      if (b.type === "river") continue;
      const el = document.createElement("div");
      el.className = `mlab body ${b.type}` + (b.area_km2 > 20 || b.type === "sea" ? " big" : "");
      el.textContent = b.type === "sea" ? b.label.replace(/^More: /, "") : b.label;
      new Marker({ element: el, anchor: b.type === "sea" ? "center" : "top", offset: [0, b.type === "sea" ? 0 : 12] }).setLngLat(b.centre).addTo(m);
      this.bodyMarkers.set(b.id, el);
    }
    const upd = () => {
      const z = m.getZoom();
      this.container.classList.toggle("z-far", z < 9.4);
      this.container.classList.toggle("z-mid", z >= 9.4 && z < 10.4);
    };
    m.on("zoom", upd);
    upd();
  }

  private wire() {
    const m = this.map;
    const hit = (p: { x: number; y: number }, layers: string[], r = 5) => {
      const present = layers.filter((id) => m.getLayer(id) && m.getLayoutProperty(id, "visibility") !== "none");
      if (!present.length) return undefined;
      return m.queryRenderedFeatures([[p.x - r, p.y - r], [p.x + r, p.y + r]], { layers: present })[0];
    };
    m.on("click", (e) => {
      const pt = hit(e.point, ["pts-kup", "pts-hid"], 7);
      if (pt) return this.h.onPoint(pt.properties?.k as "kup" | "hid", String(pt.properties?.id));
      const body = hit(e.point, ["mon-pt", "mon-fill"]);
      if (body) return this.h.onBody(String(body.properties?.id));
      const river = hit(e.point, ["rivers-mon", "rivers", "streams"], 6);
      if (river?.properties?.n) return this.h.onRiver(String(river.properties.n));
      const mu = m.queryRenderedFeatures(e.point, { layers: ["muni-fill"] })[0];
      if (mu) this.h.onMuni(String(mu.properties?.slug));
    });
    let queued = false;
    m.on("mousemove", (e) => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        const off = hit(e.point, ["pts-kup", "pts-hid", "off-pt"], 7);
        const body = off ? undefined : hit(e.point, ["mon-pt", "mon-fill"]);
        const other = body || off ? undefined : hit(e.point, ["rivers-mon", "rivers", "streams", "res-fill", "body-fill", "wet-fill"], 6);
        let text = "";
        if (off) text = String(off.properties?.tip ?? "");
        else if (body) text = `${body.properties?.label}: ${this.tips.get(String(body.properties?.id)) ?? ""}`;
        else if (other) {
          const kind = other.layer.id.startsWith("rivers") ? "rijeka" : other.layer.id === "streams" ? "potok" : other.layer.id === "wet-fill" ? "močvara" : other.layer.id === "res-fill" ? "akumulacija" : "vodno tijelo";
          const p = other.properties ?? {};
          text = `${p.n ? p.n + ", " : "bez imena u OSM-u, "}${kind}`;
        }
        m.getCanvas().style.cursor = off || body || (other && other.properties?.n) ? "pointer" : "";
        if (!text) { this.tip.hidden = true; return; }
        this.tip.hidden = false;
        this.tip.textContent = text;
        const w = this.container.clientWidth;
        this.tip.style.transform = `translate(${Math.min(e.point.x + 14, w - 270)}px, ${Math.max(e.point.y - 8, 8)}px)`;
      });
    });
    m.getCanvas().addEventListener("mouseleave", () => { this.tip.hidden = true; });
    m.on("movestart", () => { this.tip.hidden = true; });
  }

  // ---------------------------------------------------------------- public controls
  setVisible(key: LayerKey, on: boolean) {
    for (const id of GROUP[key]) if (this.map.getLayer(id)) this.map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
    if (key === "monitored") this.bodyMarkers.forEach((el) => el.classList.toggle("off", !on));
  }

  /** Official measuring points of the chosen water (empty array clears them). */
  setOfficial(pts: OfficialPoint[]) {
    const src = this.map.getSource("off") as GeoJSONSource | undefined;
    if (!src) return;
    src.setData({
      type: "FeatureCollection",
      features: pts.map((p) => ({ type: "Feature", properties: { k: p.kind, tip: p.tip, c: p.kind === "kup" ? (p.cls ? BATH_COLOUR[p.cls] : "rgba(0,0,0,0)") : "" }, geometry: { type: "Point", coordinates: p.lonlat } })),
    });
  }

  /** All beaches and gauges of the two questions. */
  setPoints(pts: QPoint[]) {
    const src = this.map.getSource("pts") as GeoJSONSource | undefined;
    src?.setData({
      type: "FeatureCollection",
      features: pts.map((p) => ({ type: "Feature", properties: { k: p.kind, id: p.id, key: `${p.kind}:${p.id}`, tip: p.tip, c: p.c || "rgba(0,0,0,0)" }, geometry: { type: "Point", coordinates: p.lonlat } })),
    });
  }
  /** Show beaches or gauges. */
  setMode(mode: "kup" | "hid") {
    this.map.setLayoutProperty("pts-kup", "visibility", mode === "kup" ? "visible" : "none");
    this.map.setLayoutProperty("pts-hid", "visibility", mode === "hid" ? "visible" : "none");
  }
  /** Ring round the chosen beach or gauge ("" clears it). */
  selectPoint(key: string, lonlat?: [number, number]) {
    this.map.setFilter("pts-sel", ["==", ["get", "key"], key] as never);
    if (lonlat) this.map.flyTo({ center: lonlat, zoom: Math.max(this.map.getZoom(), 10.5), duration: reduced() ? 0 : 900, essential: false });
  }

  setBodyColours(c: Map<string, BodyColour>) {
    (this.map.getSource("mon") as GeoJSONSource).setData(this.bodyFeatures(c));
    (this.map.getSource("monpts") as GeoJSONSource).setData(this.pointFeatures(c));
    this.tips = new globalThis.Map([...c].map(([id, v]) => [id, v.text]));
    // monitored rivers: colour each name by its standing
    const rivers = this.bodies.filter((b) => b.type === "river" && b.river);
    const names = rivers.map((b) => b.river!);
    this.map.setFilter("rivers-mon", ["in", ["get", "n"], ["literal", names.length ? names : [""]]] as never);
    const expr: unknown[] = ["match", ["get", "n"]];
    for (const b of rivers) expr.push(b.river!, STANDING_COLOUR[c.get(b.id)?.standing ?? "nema_poredenja"] === STANDING_COLOUR.nema_poredenja ? COLOUR.light : STANDING_COLOUR[c.get(b.id)!.standing]);
    expr.push(COLOUR.light);
    this.map.setPaintProperty("rivers-mon", "line-color", (rivers.length ? expr : COLOUR.light) as never);
  }

  /** Show only this municipality's water and dim the rest. Empty string = whole country. */
  setMuni(slug: string, bodyIds: string[]) {
    this.muni = slug;
    const m = this.map;
    const f: unknown[] | null = slug ? ["==", ["get", "m"], slug] : null;
    const classF: Record<string, unknown[]> = {
      "body-fill": ["!=", ["get", "k"], "akumulacija"], "body-line": ["!=", ["get", "k"], "akumulacija"],
      "res-fill": ["==", ["get", "k"], "akumulacija"], "res-line": ["==", ["get", "k"], "akumulacija"],
    };
    for (const id of BY_MUNI) {
      const cf = classF[id];
      const parts: unknown[] = [];
      if (cf) parts.push(cf);
      if (f) parts.push(f);
      m.setFilter(id, (parts.length === 0 ? null : parts.length === 1 ? parts[0] : ["all", ...parts]) as never);
    }
    const monF = slug ? (["in", ["get", "id"], ["literal", bodyIds]] as never) : null;
    for (const id of ["mon-fill", "mon-line", "mon-pt"]) m.setFilter(id, monF);
    m.setFilter("muni-dim", slug ? (["!=", ["get", "slug"], slug] as never) : (["==", ["get", "slug"], "~none~"] as never));
    m.setFilter("muni-focus", ["==", ["get", "slug"], slug] as never);
    this.muniMarkers.forEach(({ el, slug: s }) => { el.classList.toggle("sel", s === slug); el.classList.toggle("dim", !!slug && s !== slug); });
    this.bodyMarkers.forEach((el, id) => el.classList.toggle("hide", !!slug && !bodyIds.includes(id) && id !== this.sel));
    if (slug) {
      const f2 = this.boundaries.features.find((x) => x.properties.slug === slug);
      if (f2) this.fit(bboxOf(f2));
    } else this.fit(MNE_ARR, 8);
  }

  selectBody(id: string) {
    this.sel = id;
    this.map.setFilter("mon-sel", ["==", ["get", "id"], id] as never);
    this.map.setFilter("mon-pt-sel", ["==", ["get", "id"], id] as never);
    this.bodyMarkers.forEach((el, k) => el.classList.toggle("sel", k === id));
  }
  flyToBody(id: string) {
    const b = this.polys.get(id);
    if (!b) return;
    if (b.bb) return this.fit(b.bb);
    const box = b.geometry ? polyBox(b.geometry as GeoJSON.Polygon | GeoJSON.MultiPolygon) : null;
    if (box) this.fit(box, b.type === "sea" ? 11 : b.area_km2 > 20 ? 10 : 12.5);
    else if (Number.isFinite(b.centre?.[0]) && Number.isFinite(b.centre?.[1])) this.map.flyTo({ center: b.centre, zoom: 10, duration: reduced() ? 0 : 1100, essential: false });
  }
  selectRiver(name: string, bb?: [number, number, number, number]) {
    this.map.setFilter("rivers-hl", ["==", ["get", "n"], name] as never);
    if (name && bb) this.fit(bb);
  }
  /** Fly to a searched place and drop a small marker there. */
  /** screen position (client px) of a lon/lat, for the fluid ripple */
  clientPoint(lon: number, lat: number): [number, number] {
    const p = this.map.project([lon, lat]);
    const r = this.container.getBoundingClientRect();
    return [r.left + p.x, r.top + p.y];
  }
  flyToPoint(lon: number, lat: number, label: string, zoom = 12) {
    this.pin?.remove();
    const el = document.createElement("div");
    el.className = "pin";
    el.title = label;
    this.pin = new Marker({ element: el, anchor: "center" }).setLngLat([lon, lat]).addTo(this.map);
    this.map.flyTo({ center: [lon, lat], zoom, duration: reduced() ? 0 : 1100, essential: false });
  }
  clearPin() { this.pin?.remove(); this.pin = null; }

  private fit(b: [number, number, number, number], maxZoom = 12) {
    const narrow = this.container.clientWidth < 700;
    this.map.fitBounds([[b[0], b[1]], [b[2], b[3]]], {
      padding: narrow ? { top: 32, bottom: 32, left: 20, right: 20 } : { top: this.pad.top, bottom: this.pad.bottom, left: this.pad.left, right: this.pad.right },
      duration: reduced() ? 0 : 1100, maxZoom, essential: false,
    });
  }
  zoomBy(d: number) { this.map.easeTo({ zoom: this.map.getZoom() + d, duration: reduced() ? 0 : 250 }); }
  get currentMuni() { return this.muni; }
}
