// The MapLibre map of the Voda page. No basemap tiles: municipality borders, water layers and lakes are drawn by us on a dark ground.
import "maplibre-gl/dist/maplibre-gl.css";
import "../../map/worker";
import { Map as MapLibreMap, Marker, type GeoJSONSource, type LngLatBoundsLike } from "maplibre-gl";
import type { Boundaries, MuniFeature } from "../../data/extras";
import { MAP_TEXT } from "../../map/basemap";
import { waterUrl, type LakeMeta, type OccurrenceMeta } from "./data";
import { STANDING_COLOUR, type Standing } from "./model";

export const COLOUR = { night: "#02070A", night2: "#0B1822", blue: "#0297DE", ice: "#8ED8FF", deep: "#0A5C99", melon: "#FC734D", ink: "#E8EEF3", muted: "#B9C6CF" };
const MNE_ARR: [number, number, number, number] = [18.4, 41.8, 20.4, 43.6];
const MNE_BOUNDS: LngLatBoundsLike = MNE_ARR;
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Layer switches and the map layers each one owns. */
export type LayerKey = "lakes" | "bodies" | "reservoirs" | "rivers" | "streams" | "wetlands" | "hydro" | "occurrence";
const GROUP: Record<LayerKey, string[]> = {
  lakes: ["lakes-fill", "lakes-line", "lakes-sel", "lakes-pt", "lakes-pt-sel"],
  bodies: ["body-fill", "body-line"],
  reservoirs: ["res-fill", "res-line"],
  rivers: ["rivers", "rivers-hl"],
  streams: ["streams"],
  wetlands: ["wet-fill", "wet-line"],
  hydro: ["hydro"],
  occurrence: ["occ"],
};
/** Layers that carry a municipality slug `m` in their properties and can be filtered by it. */
const BY_MUNI = ["body-fill", "body-line", "res-fill", "res-line", "rivers", "streams", "wet-fill", "wet-line", "hydro"];

export interface MapHandlers {
  onLake(id: string): void;
  onRiver(name: string): void;
  onMuni(slug: string): void;
}

export interface LakeColour {
  standing: Standing;
  /** shown on hover, e.g. "viša od uobičajene" */
  text: string;
}

function ringArea(r: number[][]): number {
  let a = 0;
  for (let i = 0; i < r.length - 1; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1];
  return a / 2;
}
/** Centroid of the biggest ring of a municipality, for its label. */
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
function lakeBox(l: LakeMeta): [number, number, number, number] {
  let a = 180, b = 90, c = -180, d = -90;
  for (const [lon, lat] of l.geometry.coordinates[0]) { a = Math.min(a, lon); c = Math.max(c, lon); b = Math.min(b, lat); d = Math.max(d, lat); }
  return [a, b, c, d];
}

const stClr = ["match", ["get", "s"], "znatno_nize", STANDING_COLOUR.znatno_nize, "nize", STANDING_COLOUR.nize, "uobicajeno", STANDING_COLOUR.uobicajeno, "vise", STANDING_COLOUR.vise, "znatno_vise", STANDING_COLOUR.znatno_vise, STANDING_COLOUR.nema_poredenja] as unknown as string;

export class WaterMap {
  readonly map: MapLibreMap;
  readonly ready: Promise<void>;
  private muniMarkers: { el: HTMLElement; slug: string }[] = [];
  private lakeMarkers = new Map<string, HTMLElement>();
  private tip = document.createElement("div");
  private lakeFeatures: GeoJSON.Feature[] = [];
  private muni = "";
  private lakeSel = "";
  /** space the page keeps free at the bottom of the map (the chart strip) when the map is wide */
  bottomPad = 90;

  constructor(
    private container: HTMLElement,
    private boundaries: Boundaries,
    private lakes: LakeMeta[],
    private occ: OccurrenceMeta,
    private h: MapHandlers,
  ) {
    this.map = new MapLibreMap({
      container,
      style: { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": COLOUR.night } }] },
      bounds: MNE_BOUNDS,
      fitBoundsOptions: { padding: 30 },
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
    this.ready = new Promise((res) => this.map.on("load", () => { this.build(); res(); }));
  }

  private build() {
    const m = this.map;
    const [w, s, e, n] = this.occ.bounds;
    m.addSource("muni", { type: "geojson", data: this.boundaries as unknown as GeoJSON.FeatureCollection });
    m.addSource("occ", { type: "image", url: waterUrl("occurrence.png"), coordinates: [[w, n], [e, n], [e, s], [w, s]] });
    for (const [id, file] of [["wet", "wetlands.json"], ["bodies", "bodies.json"], ["streams", "streams.json"], ["rivers", "rivers.json"], ["hydro", "hydro.json"]] as const) {
      m.addSource(id, { type: "geojson", data: waterUrl(file), tolerance: 0.6 });
    }
    this.lakeFeatures = this.lakes.map((l) => ({ type: "Feature", properties: { id: l.id, label: l.label, s: "nema_poredenja" }, geometry: l.geometry }));
    m.addSource("lakes", { type: "geojson", data: { type: "FeatureCollection", features: this.lakeFeatures } });
    m.addSource("lakepts", {
      type: "geojson",
      data: { type: "FeatureCollection", features: this.lakes.map((l) => ({ type: "Feature", properties: { id: l.id, label: l.label, s: "nema_poredenja" }, geometry: { type: "Point", coordinates: l.centre } })) },
    });

    m.addLayer({ id: "muni-fill", type: "fill", source: "muni", paint: { "fill-color": COLOUR.night2, "fill-opacity": 1 } });
    m.addLayer({ id: "occ", type: "raster", source: "occ", paint: { "raster-opacity": 0.85, "raster-fade-duration": 0 } });
    m.addLayer({ id: "wet-fill", type: "fill", source: "wet", paint: { "fill-color": "#1F6FA8", "fill-opacity": 0.35 } });
    m.addLayer({ id: "wet-line", type: "line", source: "wet", paint: { "line-color": "#4FA8E0", "line-opacity": 0.8, "line-width": 1, "line-dasharray": [2, 2] } });
    m.addLayer({ id: "body-fill", type: "fill", source: "bodies", filter: ["!=", ["get", "k"], "akumulacija"], paint: { "fill-color": COLOUR.blue, "fill-opacity": 0.5 } });
    m.addLayer({ id: "body-line", type: "line", source: "bodies", filter: ["!=", ["get", "k"], "akumulacija"], paint: { "line-color": COLOUR.ice, "line-opacity": 0.7, "line-width": 0.8 } });
    m.addLayer({ id: "res-fill", type: "fill", source: "bodies", filter: ["==", ["get", "k"], "akumulacija"], paint: { "fill-color": "#5CC4F2", "fill-opacity": 0.6 } });
    m.addLayer({ id: "res-line", type: "line", source: "bodies", filter: ["==", ["get", "k"], "akumulacija"], paint: { "line-color": COLOUR.ice, "line-width": 1.4 } });
    m.addLayer({
      id: "streams", type: "line", source: "streams", minzoom: 8.2,
      paint: { "line-color": "#3FA9E8", "line-opacity": ["interpolate", ["linear"], ["zoom"], 8.2, 0.35, 11, 0.7], "line-width": ["interpolate", ["linear"], ["zoom"], 8.2, 0.4, 12, 1.3] },
    });
    m.addLayer({
      id: "hydro", type: "line", source: "hydro", layout: { "line-cap": "round" },
      paint: {
        "line-color": COLOUR.ice, "line-opacity": 0.9,
        "line-width": ["interpolate", ["linear"], ["get", "q"], 0.3, 0.6, 5, 1.6, 50, 3.4, 300, 6],
      },
    });
    m.addLayer({
      id: "rivers", type: "line", source: "rivers", layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": COLOUR.blue, "line-opacity": 0.95, "line-width": ["interpolate", ["linear"], ["zoom"], 6.5, 0.8, 10, 1.8, 14, 4] },
    });
    m.addLayer({
      id: "rivers-hl", type: "line", source: "rivers", filter: ["==", ["get", "n"], ""], layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": COLOUR.ink, "line-width": ["interpolate", ["linear"], ["zoom"], 6.5, 2.6, 10, 4, 14, 7] },
    });
    m.addLayer({
      id: "lakes-fill", type: "fill", source: "lakes",
      paint: { "fill-color": stClr, "fill-opacity": ["case", ["==", ["get", "s"], "nema_poredenja"], 0.4, 0.74] },
    });
    m.addLayer({
      id: "lakes-line", type: "line", source: "lakes",
      paint: { "line-color": ["case", ["==", ["get", "s"], "nema_poredenja"], COLOUR.muted, COLOUR.night], "line-width": 1.2, "line-dasharray": [1, 0] },
    });
    m.addLayer({ id: "lakes-sel", type: "line", source: "lakes", filter: ["==", ["get", "id"], ""], paint: { "line-color": COLOUR.ink, "line-width": 3.2 } });
    // small lakes are invisible at country zoom, so each gets a dot that fades out when the polygon is large enough
    m.addLayer({
      id: "lakes-pt", type: "circle", source: "lakepts",
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 6.5, 6, 10, 8, 12, 9],
        "circle-color": stClr,
        "circle-opacity": ["interpolate", ["linear"], ["zoom"], 10.2, 1, 11.6, 0],
        "circle-stroke-color": ["case", ["==", ["get", "s"], "nema_poredenja"], COLOUR.muted, COLOUR.night],
        "circle-stroke-width": 1.5,
        "circle-stroke-opacity": ["interpolate", ["linear"], ["zoom"], 10.2, 1, 11.6, 0],
      },
    });
    m.addLayer({
      id: "lakes-pt-sel", type: "circle", source: "lakepts", filter: ["==", ["get", "id"], ""],
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 6.5, 10, 10, 13, 12, 14], "circle-color": "rgba(0,0,0,0)",
        "circle-stroke-color": COLOUR.ink, "circle-stroke-width": 2.6,
        "circle-stroke-opacity": ["interpolate", ["linear"], ["zoom"], 10.2, 1, 11.6, 0],
      },
    });
    m.addLayer({ id: "muni-dim", type: "fill", source: "muni", filter: ["==", ["get", "slug"], "~none~"], paint: { "fill-color": COLOUR.night, "fill-opacity": 0.72 } });
    m.addLayer({ id: "muni-line", type: "line", source: "muni", paint: { "line-color": COLOUR.blue, "line-opacity": 0.5, "line-width": 1 } });
    m.addLayer({ id: "muni-focus", type: "line", source: "muni", filter: ["==", ["get", "slug"], ""], paint: { "line-color": COLOUR.ice, "line-width": 2.4 } });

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
    for (const l of this.lakes) {
      const el = document.createElement("div");
      el.className = "mlab lake" + (l.area_km2 > 20 ? " big" : "");
      el.textContent = l.label;
      new Marker({ element: el, anchor: "top", offset: [0, 12] }).setLngLat(l.centre).addTo(m);
      this.lakeMarkers.set(l.id, el);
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
    const hit = (p: { x: number; y: number }, layers: string[]) => {
      const present = layers.filter((id) => m.getLayer(id) && m.getLayoutProperty(id, "visibility") !== "none");
      if (!present.length) return undefined;
      const r = 5;
      return m.queryRenderedFeatures([[p.x - r, p.y - r], [p.x + r, p.y + r]], { layers: present })[0];
    };
    m.on("click", (e) => {
      const lake = hit(e.point, ["lakes-pt", "lakes-fill"]);
      if (lake) return this.h.onLake(String(lake.properties?.id));
      const river = hit(e.point, ["rivers"]);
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
        const lake = hit(e.point, ["lakes-pt", "lakes-fill"]);
        const other = lake ? undefined : hit(e.point, ["rivers", "res-fill", "body-fill", "streams", "wet-fill"]);
        let text = "";
        if (lake) text = `${lake.properties?.label}: ${this.lakeTips.get(String(lake.properties?.id)) ?? ""}`;
        else if (other) {
          const kind = other.layer.id === "rivers" ? "rijeka" : other.layer.id === "streams" ? "potok" : other.layer.id === "wet-fill" ? "močvara" : other.layer.id === "res-fill" ? "akumulacija" : "vodno tijelo";
          const p = other.properties ?? {};
          text = `${p.n ? p.n + ", " : "bez imena u OSM-u, "}${kind}`;
        }
        m.getCanvas().style.cursor = lake || other?.layer.id === "rivers" ? "pointer" : "";
        if (!text) { this.tip.hidden = true; return; }
        this.tip.hidden = false;
        this.tip.textContent = text;
        const w = this.container.clientWidth;
        this.tip.style.transform = `translate(${Math.min(e.point.x + 14, w - 250)}px, ${Math.max(e.point.y - 8, 8)}px)`;
      });
    });
    m.getCanvas().addEventListener("mouseleave", () => { this.tip.hidden = true; });
    m.on("movestart", () => { this.tip.hidden = true; });
  }
  private lakeTips = new Map<string, string>();

  // ---------------------------------------------------------------- public controls
  setVisible(key: LayerKey, on: boolean) {
    for (const id of GROUP[key]) if (this.map.getLayer(id)) this.map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
    if (key === "lakes") this.lakeMarkers.forEach((el) => el.classList.toggle("off", !on));
  }

  setLakeColours(c: Map<string, LakeColour>) {
    const mk = (geom: (l: LakeMeta) => GeoJSON.Geometry): GeoJSON.FeatureCollection => ({
      type: "FeatureCollection",
      features: this.lakes.map((l) => ({ type: "Feature", properties: { id: l.id, label: l.label, s: c.get(l.id)?.standing ?? "nema_poredenja" }, geometry: geom(l) })),
    });
    (this.map.getSource("lakes") as GeoJSONSource).setData(mk((l) => l.geometry));
    (this.map.getSource("lakepts") as GeoJSONSource).setData(mk((l) => ({ type: "Point", coordinates: l.centre })));
    this.lakeTips = new Map([...c].map(([id, v]) => [id, v.text]));
  }

  /** Show only this municipality's water and dim the rest. Empty string = whole country. */
  setMuni(slug: string, lakeIdsInMuni: string[]) {
    this.muni = slug;
    const m = this.map;
    const f: unknown[] | null = slug ? ["==", ["get", "m"], slug] : null;
    // bodies layers keep their class filter, so combine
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
    const lakeF = slug ? (["in", ["get", "id"], ["literal", lakeIdsInMuni]] as never) : null;
    for (const id of ["lakes-fill", "lakes-line", "lakes-pt"]) m.setFilter(id, lakeF);
    m.setFilter("muni-dim", slug ? (["!=", ["get", "slug"], slug] as never) : (["==", ["get", "slug"], "~none~"] as never));
    m.setFilter("muni-focus", ["==", ["get", "slug"], slug] as never);
    this.muniMarkers.forEach(({ el, slug: s }) => { el.classList.toggle("sel", s === slug); el.classList.toggle("dim", !!slug && s !== slug); });
    this.lakeMarkers.forEach((el, id) => el.classList.toggle("hide", !!slug && !lakeIdsInMuni.includes(id) && id !== this.lakeSel));
    if (slug) {
      const f2 = this.boundaries.features.find((x) => x.properties.slug === slug);
      if (f2) this.fit(bboxOf(f2));
    } else this.fit(MNE_ARR, 8);
  }

  selectLake(id: string) {
    this.lakeSel = id;
    this.map.setFilter("lakes-sel", ["==", ["get", "id"], id] as never);
    this.map.setFilter("lakes-pt-sel", ["==", ["get", "id"], id] as never);
    this.lakeMarkers.forEach((el, k) => el.classList.toggle("sel", k === id));
  }
  flyToLake(id: string) {
    const l = this.lakes.find((x) => x.id === id);
    if (l) this.fit(lakeBox(l), l.area_km2 > 20 ? 10 : 12.5);
  }
  selectRiver(name: string, bb?: [number, number, number, number]) {
    this.map.setFilter("rivers-hl", ["==", ["get", "n"], name] as never);
    if (name && bb) this.fit(bb);
  }

  private fit(b: [number, number, number, number], maxZoom = 12) {
    const narrow = this.container.clientWidth < 700;
    const left = narrow ? 24 : Math.min(this.container.clientWidth * 0.34, 440);
    this.map.fitBounds([[b[0], b[1]], [b[2], b[3]]], {
      padding: { top: 48, bottom: narrow ? 40 : this.bottomPad, left, right: narrow ? 24 : 48 },
      duration: reduced() ? 0 : 1100, maxZoom, essential: false,
    });
  }
  zoomBy(d: number) {
    this.map.easeTo({ zoom: this.map.getZoom() + d, duration: reduced() ? 0 : 250 });
  }
  get currentMuni() { return this.muni; }
}
