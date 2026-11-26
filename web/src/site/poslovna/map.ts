// The MapLibre map of the Poslovna lokacija tool: a free street basemap or satellite (basemap.ts) under our own layers.
// Our layers (borders, hex cells, points, roads, the clicked spot) live in the style from the start and never depend on the tiles.
import "maplibre-gl/dist/maplibre-gl.css";
import "../../map/worker";
import { cellToBoundary } from "h3-js";
import { Map as MapLibreMap, Marker, NavigationControl, Popup, type GeoJSONSource, type GeoJSONSourceSpecification, type LayerSpecification } from "maplibre-gl";
import type { Boundaries, MuniFeature } from "../../data/extras";
import { MAP_TEXT } from "../../map/basemap";
import { LAYER_SINGULAR } from "../../explain/location-tool";
import type { Points, Roads } from "./data";
import { BASE_CREDIT, OFM_GLYPHS, baseLayers, baseSources, isTileError, setBase, type BaseMode } from "./basemap";
import { RAMP, circleRing } from "./model";

export const COLOUR = { night: "#02070A", night2: "#0B1822", blue: "#0297DE", melon: "#FC734D", ink: "#E8EEF3", muted: "#B9C6CF", green: "#5BD18B", sand: "#F2D98A", sky: "#72C8EF" };
/** Cells that a hard rule removes: a dark, desaturated night tone, clearly outside the blue ramp. */
export const EXCLUDED_FILL = "#2B353C";
const MNE_BOUNDS: [number, number, number, number] = [18.4, 41.8, 20.4, 43.6];
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/** the map runs under the glass column on wide screens, so the camera keeps clear of it */
const colWidth = () => (matchMedia("(width > 900px)").matches ? (document.querySelector<HTMLElement>(".pl-col")?.offsetWidth ?? 0) + 12 : 0);
const easeOut = (t: number) => 1 - Math.pow(1 - t, 4);

export interface HexItem {
  id: string;
  /** shown value (score, demand, competition 0..100, or people) */
  v: number;
  /** colour class 0..4, or -1 for a cell a hard rule removes */
  b: number;
  /** why the cell is removed (shown on hover), empty when it is scored */
  r?: string;
}

export interface PointGroup {
  cat: string;
  colour: string;
  /** larger dots for the competitors, the thing the visitor weighs against demand */
  big: boolean;
  /** a hollow ring instead of a filled dot, a second cue besides colour */
  ring?: boolean;
}

export interface MapHandlers {
  /** a click on empty map: analyse this spot */
  onSpot(lon: number, lat: number): void;
  onHover(h: { id: string; v: number; r: string } | null): void;
  /** the street or satellite tiles could not be loaded; the page keeps working */
  onBaseError(): void;
}

const ringCache = new Map<string, number[][]>();
function ringOf(id: string): number[][] {
  let r = ringCache.get(id);
  if (!r) {
    r = cellToBoundary(id, true) as number[][];
    // GeoJSON rings must be closed: the first vertex is repeated at the end
    r = [...r, r[0]];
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
  private pins: Array<{ marker: Marker; el: HTMLButtonElement }> = [];
  private hoverPop: Popup | null = null;
  private pinned: Popup | null = null;
  private hovered: string | null = null;
  private mode: BaseMode = "streets";
  private slug: string | null = null;
  private baseFailed = false;

  constructor(container: HTMLElement, private boundaries: Boundaries, private h: MapHandlers) {
    const layers: LayerSpecification[] = [
      ...baseLayers(),
      { id: "muni-fill", type: "fill", source: "muni", paint: { "fill-color": COLOUR.night, "fill-opacity": 0.5 } },
      {
        id: "hex-fill", type: "fill", source: "hex",
        paint: {
          "fill-color": ["match", ["get", "b"], -1, EXCLUDED_FILL, 0, RAMP[0], 1, RAMP[1], 2, RAMP[2], 3, RAMP[3], RAMP[4]],
          "fill-opacity": ["match", ["get", "b"], -1, 0.5, 0, 0.34, 0.72],
          "fill-outline-color": "rgba(2,7,10,0.5)",
        },
      },
      {
        id: "roads", type: "line", source: "roads", layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": COLOUR.ink,
          "line-opacity": 0.62,
          "line-width": ["interpolate", ["linear"], ["zoom"], 7, ["match", ["get", "c"], "motorway", 1.4, "trunk", 1.4, "primary", 0.9, 0.4], 14, ["match", ["get", "c"], "motorway", 4.5, "trunk", 4.5, "primary", 3.4, "secondary", 2.6, 1.6]],
        },
      },
      { id: "muni-line", type: "line", source: "muni", paint: { "line-color": COLOUR.blue, "line-opacity": 0.7, "line-width": 1 } },
      { id: "muni-focus", type: "line", source: "muni", filter: ["==", ["get", "slug"], ""], paint: { "line-color": COLOUR.blue, "line-width": 2.6 } },
      { id: "iso-fill", type: "fill", source: "iso", paint: { "fill-color": COLOUR.sky, "fill-opacity": 0.07 } },
      { id: "iso-line", type: "line", source: "iso", paint: { "line-color": COLOUR.sky, "line-width": 1.6, "line-opacity": 0.9 } },
      { id: "iso-label", type: "symbol", source: "iso", layout: { "symbol-placement": "line", "text-field": ["concat", ["to-string", ["get", "contour"]], " min"], "text-font": ["Noto Sans Bold"], "text-size": 11 }, paint: { "text-color": COLOUR.sky, "text-halo-color": COLOUR.night, "text-halo-width": 1.6 } },
      { id: "spot-fill", type: "fill", source: "spot", filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": COLOUR.melon, "fill-opacity": 0.1 } },
      { id: "spot-line", type: "line", source: "spot", filter: ["==", ["geometry-type"], "Polygon"], paint: { "line-color": COLOUR.melon, "line-width": 2, "line-dasharray": [2, 2] } },
      {
        id: "poi", type: "circle", source: "poi", filter: ["in", ["get", "cat"], ["literal", []]],
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 7, 1.8, 12, 3.6, 16, 6.5],
          "circle-color": COLOUR.ink,
          "circle-stroke-color": COLOUR.night,
          "circle-stroke-width": 1.2,
        },
      },
      {
        id: "spot-pt", type: "circle", source: "spot", filter: ["==", ["geometry-type"], "Point"],
        paint: { "circle-radius": 6, "circle-color": COLOUR.melon, "circle-stroke-color": COLOUR.night, "circle-stroke-width": 2.5 },
      },
    ];
    const empty = { type: "geojson", data: EMPTY } as const;
    this.map = new MapLibreMap({
      container,
      style: {
        version: 8,
        glyphs: OFM_GLYPHS,
        sources: {
          ...baseSources(),
          muni: { type: "geojson", data: this.boundaries as unknown as GeoJSONSourceSpecification["data"] },
          hex: { type: "geojson", data: EMPTY, tolerance: 0, buffer: 8 }, roads: empty, poi: empty, spot: empty, iso: empty,
        },
        layers,
      },
      bounds: MNE_BOUNDS,
      fitBoundsOptions: { padding: { top: 24, bottom: 24, left: 24, right: 24 + colWidth() } },
      // on a phone the page must still scroll past the map, on a desktop the wheel zooms it
      cooperativeGestures: matchMedia("(width <= 900px)").matches,
      locale: MAP_TEXT,
      dragRotate: false,
      pitchWithRotate: false,
      attributionControl: false,
      maxZoom: 18,
      minZoom: 6,
    });
    this.map.touchZoomRotate.disableRotation();
    this.map.addControl(new NavigationControl({ showCompass: false }), "top-right");
    new ResizeObserver(() => this.map.resize()).observe(container);
    this.map.on("error", (e) => {
      if (this.baseFailed || !isTileError(e as never)) return;
      this.baseFailed = true;
      this.h.onBaseError();
    });
    // `style.load` fires when the style JSON is parsed, whether or not the tile hosts answer
    this.ready = new Promise((res) => {
      this.map.once("style.load", () => {
        this.build();
        res();
      });
    });
  }

  private build() {
    const m = this.map;
    this.setBaseMode("streets");
    m.on("click", (e) => {
      const poi = m.queryRenderedFeatures(e.point, { layers: ["poi"] })[0];
      if (poi) return this.showPoint(poi, true);
      this.pinned?.remove();
      this.h.onSpot(e.lngLat.lng, e.lngLat.lat);
    });
    let queued = false;
    m.on("mousemove", (e) => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        const poi = m.queryRenderedFeatures(e.point, { layers: ["poi"] })[0];
        const hex = poi ? undefined : m.queryRenderedFeatures(e.point, { layers: ["hex-fill"] })[0];
        m.getCanvas().style.cursor = "crosshair";
        if (poi) { this.showPoint(poi, false); m.getCanvas().style.cursor = "pointer"; } else if (!this.pinned) { this.hoverPop?.remove(); this.hoverPop = null; }
        const id = hex ? String(hex.properties?.id) : null;
        if (id === this.hovered) return;
        this.hovered = id;
        this.h.onHover(hex ? { id: id!, v: Number(hex.properties?.v), r: String(hex.properties?.r ?? "") } : null);
      });
    });
    m.on("mouseout", () => { this.hovered = null; this.h.onHover(null); this.hoverPop?.remove(); this.hoverPop = null; });
  }

  get baseCredit(): string { return BASE_CREDIT[this.mode]; }

  setBaseMode(mode: BaseMode) {
    this.mode = mode;
    setBase(this.map, mode);
    this.paintMunicipalities();
  }

  private paintMunicipalities() {
    const m = this.map;
    const slug = this.slug;
    if (this.mode === "none") {
      m.setPaintProperty("muni-fill", "fill-color", slug ? ["case", ["==", ["get", "slug"], slug], "#0E2231", "#07121A"] : COLOUR.night2);
      m.setPaintProperty("muni-fill", "fill-opacity", 0.95);
    } else {
      // on a basemap the opština stays clear and the rest of the country is dimmed
      m.setPaintProperty("muni-fill", "fill-color", COLOUR.night);
      m.setPaintProperty("muni-fill", "fill-opacity", slug ? ["case", ["==", ["get", "slug"], slug], 0, 0.5] : 0.12);
    }
  }

  private showPoint(f: GeoJSON.Feature, sticky: boolean) {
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
    if (sticky) {
      this.pinned?.remove();
      this.hoverPop?.remove();
      this.hoverPop = null;
      this.pinned = new Popup({ className: "pl-pop", closeButton: true, maxWidth: "280px", offset: 10 }).setLngLat(coords).setDOMContent(box).addTo(this.map);
      this.pinned.on("close", () => { this.pinned = null; });
    } else if (!this.pinned) {
      this.hoverPop?.remove();
      this.hoverPop = new Popup({ className: "pl-pop hover", closeButton: false, closeOnClick: false, maxWidth: "260px", offset: 10 }).setLngLat(coords).setDOMContent(box).addTo(this.map);
    }
  }

  setHexes(items: HexItem[]) {
    const features = items.map((it) => ({ type: "Feature" as const, properties: { id: it.id, v: it.v, b: it.b, r: it.r ?? "" }, geometry: { type: "Polygon" as const, coordinates: [ringOf(it.id)] } }));
    (this.map.getSource("hex") as GeoJSONSource).setData({ type: "FeatureCollection", features });
  }

  setHexesVisible(on: boolean) {
    this.map.setLayoutProperty("hex-fill", "visibility", on ? "visible" : "none");
  }

  setPoints(p: Points) {
    const features: GeoJSON.Feature[] = [];
    for (const cat of p.categories) for (const [lon, lat, name] of p.points[cat] ?? []) features.push({ type: "Feature", properties: { cat, name }, geometry: { type: "Point", coordinates: [lon, lat] } });
    (this.map.getSource("poi") as GeoJSONSource).setData({ type: "FeatureCollection", features });
  }

  /** Which categories are drawn and in which colour. */
  setPointGroups(groups: PointGroup[]) {
    const m = this.map;
    const cats = groups.map((g) => g.cat);
    m.setFilter("poi", ["in", ["get", "cat"], ["literal", cats]]);
    const match = (pick: (g: PointGroup) => string | number, fallback: string | number) =>
      groups.length ? (["match", ["get", "cat"], ...groups.flatMap((g) => [g.cat, pick(g)]), fallback] as never) : (fallback as never);
    m.setPaintProperty("poi", "circle-color", match((g) => (g.ring ? "rgba(2,7,10,0.55)" : g.colour), COLOUR.ink));
    m.setPaintProperty("poi", "circle-stroke-color", match((g) => (g.ring ? g.colour : COLOUR.night), COLOUR.night));
    m.setPaintProperty("poi", "circle-stroke-width", match((g) => (g.ring ? 2 : 1.2), 1.2));
    const bigCats = groups.filter((g) => g.big).map((g) => g.cat).concat(["__none__"]);
    const size = (big: number, small: number) => ["case", ["in", ["get", "cat"], ["literal", bigCats]], big, small];
    m.setPaintProperty("poi", "circle-radius", ["interpolate", ["linear"], ["zoom"], 7, size(2.4, 1.8), 12, size(4.6, 3.4), 16, size(8, 6)] as never);
  }

  setRoads(r: Roads) {
    const features: GeoJSON.Feature[] = [];
    for (const c of r.classes) for (const line of r.lines[c] ?? []) features.push({ type: "Feature", properties: { c }, geometry: { type: "LineString", coordinates: line } });
    (this.map.getSource("roads") as GeoJSONSource).setData({ type: "FeatureCollection", features });
  }

  setRoadsVisible(on: boolean) {
    this.map.setLayoutProperty("roads", "visibility", on ? "visible" : "none");
  }

  /** Highlight one opština (outline and dimming of the rest) or none. */
  focusMunicipality(slug: string | null) {
    this.slug = slug;
    this.map.setFilter("muni-focus", ["==", ["get", "slug"], slug ?? ""]);
    this.paintMunicipalities();
  }

  /** [west, south, east, north] of one opština, or of the whole country. */
  municipalityBox(slug: string | null): [number, number, number, number] {
    const f = slug ? this.boundaries.features.find((x) => x.properties.slug === slug) : null;
    return f ? bboxOf(f) : MNE_BOUNDS;
  }

  /** The padding keeps the box clear of the overlays: left side of the map panel, and the top toolbar. */
  fitBox(box: [number, number, number, number], leftPx = 40, bottomPx = 56) {
    this.map.fitBounds(box, { padding: { top: 64, bottom: bottomPx, left: leftPx, right: 40 + colWidth() }, duration: reduced() ? 0 : 1100, easing: easeOut, maxZoom: 15 });
  }

  /** The clicked spot: a dot and its circle (radius in metres), or nothing. */
  setSpot(spot: { lon: number; lat: number; r: number } | null) {
    const src = this.map.getSource("spot") as GeoJSONSource | undefined;
    if (!src) return;
    if (!spot) return src.setData(EMPTY);
    src.setData({
      type: "FeatureCollection",
      features: [
        { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [circleRing(spot.lon, spot.lat, spot.r)] } },
        { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [spot.lon, spot.lat] } },
      ],
    });
  }

  /** Walking or driving isochrones from the clicked spot (Valhalla), or nothing. */
  setIso(fc: GeoJSON.FeatureCollection | null) {
    (this.map.getSource("iso") as GeoJSONSource | undefined)?.setData(fc ?? EMPTY);
  }

  setPins(places: Array<{ lon: number; lat: number; rank: number }>, onClick: (rank: number) => void) {
    this.pins.forEach((p) => p.marker.remove());
    this.pins = places.map((p) => {
      const el = document.createElement("button");
      el.className = "pl-pin";
      el.type = "button";
      const letter = String.fromCharCode(64 + p.rank);
      el.textContent = letter;
      el.setAttribute("aria-label", `Mjesto ${letter}, otvori objašnjenje`);
      el.addEventListener("click", (ev) => { ev.stopPropagation(); onClick(p.rank); });
      return { marker: new Marker({ element: el }).setLngLat([p.lon, p.lat]).addTo(this.map), el };
    });
  }

  setActivePin(rank: number | null) {
    this.pins.forEach((p, i) => p.el.classList.toggle("on", rank === i + 1));
  }

  /** Pan only when the place would sit under the info card on the right (rightPx wide). */
  reveal(lon: number, lat: number, rightPx: number) {
    const w = this.map.getContainer().clientWidth;
    const p = this.map.project([lon, lat]);
    if (p.x > w - rightPx) this.map.easeTo({ center: this.map.getCenter(), offset: [-(p.x - (w - rightPx) + 40) , 0], duration: reduced() ? 0 : 500, easing: easeOut });
  }

  /** Zoom in on a place. `offset` shifts the target away from overlays (pixels, x then y). */
  flyTo(lon: number, lat: number, minZoom: number, offset: [number, number] = [0, 0]) {
    this.map.easeTo({ center: [lon, lat], zoom: Math.max(this.map.getZoom(), minZoom), offset, duration: reduced() ? 0 : 700, easing: easeOut });
  }
}
