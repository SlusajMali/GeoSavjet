// MapLibre map for the Solarni page. Our own layers are added first and never depend on a tile server; the free basemap (basemap.ts)
// is slipped underneath afterwards, so a failed tile request leaves every layer of ours drawn.
import {
  AttributionControl,
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  type GeoJSONSource,
  type ImageSource,
  type LngLatBoundsLike,
  type MapMouseEvent,
  type StyleSpecification,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import "../../map/worker";
import { cellToBoundary } from "h3-js";
import type { Feature, FeatureCollection, Polygon } from "geojson";
import { geometryBounds, type Bounds } from "../../analysis/bounds";
import { MAP_TEXT } from "../../map/basemap";
import { BASE_GLYPHS, attachBasemap, type BaseHandle, type BaseMode } from "./basemap";
import type { SolarData } from "./data";
import type { Evaluation, PickedSite } from "./model";
import { SCORE_DOMAIN, YIELD_DOMAIN, rampExpression } from "./ramp";
import type { RasterImage } from "./yieldRaster";

export type View = "score" | "yield" | "raster";

export interface Overlays {
  /** municipality borders */
  borders: boolean;
  protectedAreas: boolean;
  grid: boolean;
  slope: boolean;
  /** outline of every candidate hexagon */
  hexes: boolean;
}

export const defaultOverlays = (): Overlays => ({ borders: true, protectedAreas: false, grid: false, slope: false, hexes: false });

const wide = () => matchMedia("(min-width: 1001px)").matches;
const COUNTRY: Bounds = [18.43, 41.85, 20.36, 43.56];
const NIGHT = "#02070A";
const BLUE = "#0297DE";
const MELON = "#FC734D";
const INK = "#E8EEF3";
const GREEN = "#5BD18B";
const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

const emptyFc = (): FeatureCollection => ({ type: "FeatureCollection", features: [] });

const style: StyleSpecification = {
  version: 8,
  glyphs: BASE_GLYPHS,
  sources: {},
  layers: [{ id: "bg", type: "background", paint: { "background-color": NIGHT } }],
};

export interface MapHandlers {
  /** any click on the map that did not hit a pin */
  onPoint(lon: number, lat: number): void;
  /** pointer moved onto another municipality (null = none); desktop only */
  onHoverMuni(slug: string | null): void;
  onBaseFail(): void;
}

export class SolarMap {
  readonly map: MapLibreMap;
  private ready: Promise<void>;
  private hexCache = new Map<string, Polygon>();
  private markers: Marker[] = [];
  private rasters = new Set<string>();
  private view: View = "raster";
  private muniSlugs: string[];
  private base: BaseHandle | null = null;
  private allSet = false;
  private hover: string | null = null;

  constructor(
    container: HTMLElement,
    private data: SolarData,
    private handlers: MapHandlers,
  ) {
    this.muniSlugs = data.slugs;
    this.map = new MapLibreMap({
      container,
      style,
      bounds: COUNTRY,
      fitBoundsOptions: { padding: this.pad() },
      maxBounds: [[17.2, 41.0], [21.6, 44.4]],
      minZoom: 5.5,
      maxZoom: 14,
      attributionControl: false,
      cooperativeGestures: false,
      dragRotate: false,
      pitchWithRotate: false,
      locale: MAP_TEXT,
    });
    this.map.touchZoomRotate.disableRotation();
    this.map.addControl(new NavigationControl({ showCompass: false }), "bottom-right");
    this.map.addControl(new AttributionControl({ compact: true, customAttribution: "Podaci: OpenStreetMap, ESA WorldCover, Copernicus DEM, PVGIS, geoBoundaries" }), "bottom-right");
    this.map.on("load", () => this.map.getContainer().querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show"));
    this.ready = new Promise((res) =>
      this.map.on("load", () => {
        this.setup();
        res();
      }),
    );
  }

  private pad() {
    return wide() ? { top: 64, bottom: 28, left: 300, right: 70 } : { top: 60, bottom: 24, left: 16, right: 16 };
  }

  private hex(id: string): Polygon {
    let g = this.hexCache.get(id);
    if (!g) {
      const ring = cellToBoundary(id, true) as number[][];
      g = { type: "Polygon", coordinates: [[...ring, ring[0]]] };
      this.hexCache.set(id, g);
    }
    return g;
  }

  private setup(): void {
    const m = this.map;
    const d = this.data;
    m.addSource("munis", { type: "geojson", data: d.boundaries });
    m.addSource("all", { type: "geojson", data: emptyFc() });
    m.addSource("match", { type: "geojson", data: emptyFc() });
    m.addSource("sel", { type: "geojson", data: emptyFc() });
    m.addSource("prot", { type: "geojson", data: d.protectedGeo });
    m.addSource("grid", { type: "geojson", data: d.gridGeo });
    m.addSource("probe", { type: "geojson", data: emptyFc() });

    // fill-opacity is tiny but not zero: the layer is only there so the pointer can tell which opština it is over
    m.addLayer({ id: "muni-fill", type: "fill", source: "munis", paint: { "fill-color": NIGHT, "fill-opacity": 0.01 } });
    m.addLayer({ id: "muni-dim", type: "fill", source: "munis", filter: ["==", ["get", "slug"], ""], paint: { "fill-color": NIGHT, "fill-opacity": 0.62 } });
    m.addLayer({ id: "all-fill", type: "fill", source: "all", paint: { "fill-color": BLUE, "fill-opacity": 0.1 } });
    m.addLayer({ id: "all-line", type: "line", source: "all", layout: { visibility: "none" }, paint: { "line-color": INK, "line-opacity": 0.28, "line-width": 0.6 } });
    m.addLayer({ id: "match-fill", type: "fill", source: "match", paint: { "fill-color": rampExpression("score", ...SCORE_DOMAIN), "fill-opacity": 0.92 } });
    m.addLayer({ id: "match-line", type: "line", source: "match", paint: { "line-color": NIGHT, "line-opacity": 0.55, "line-width": ["interpolate", ["linear"], ["zoom"], 7, 0.2, 11, 0.9] } });
    m.addLayer({ id: "prot-fill", type: "fill", source: "prot", layout: { visibility: "none" }, paint: { "fill-color": GREEN, "fill-opacity": 0.14 } });
    m.addLayer({ id: "prot-line", type: "line", source: "prot", layout: { visibility: "none" }, paint: { "line-color": GREEN, "line-width": 1.4, "line-dasharray": [3, 2] } });
    m.addLayer({ id: "grid-line", type: "line", source: "grid", filter: ["!=", ["get", "kind"], "substation"], layout: { visibility: "none" }, paint: { "line-color": INK, "line-opacity": 0.75, "line-width": ["interpolate", ["linear"], ["zoom"], 7, 0.6, 12, 1.6] } });
    m.addLayer({ id: "grid-sub", type: "circle", source: "grid", filter: ["==", ["get", "kind"], "substation"], layout: { visibility: "none" }, paint: { "circle-radius": 3, "circle-color": NIGHT, "circle-stroke-color": INK, "circle-stroke-width": 1.4 } });
    m.addLayer({ id: "muni-line", type: "line", source: "munis", paint: { "line-color": BLUE, "line-width": 1, "line-opacity": 0.85 } });
    m.addLayer({ id: "muni-sel", type: "line", source: "munis", filter: ["==", ["get", "slug"], ""], paint: { "line-color": INK, "line-width": 2.2 } });
    m.addLayer({ id: "sel-fill", type: "fill", source: "sel", paint: { "fill-color": MELON, "fill-opacity": 0.2 } });
    m.addLayer({ id: "sel-line", type: "line", source: "sel", paint: { "line-color": MELON, "line-width": 3 } });
    m.addLayer({ id: "probe", type: "circle", source: "probe", paint: { "circle-radius": 5, "circle-color": MELON, "circle-stroke-color": NIGHT, "circle-stroke-width": 2 } });

    // the free basemap goes in last, under everything above; if it fails the page says so and carries on
    try {
      this.base = attachBasemap(m, "muni-fill", "dark", this.handlers.onBaseFail);
    } catch (err) {
      console.error(err);
      this.handlers.onBaseFail();
    }

    m.on("click", (e: MapMouseEvent) => this.handlers.onPoint(e.lngLat.lng, e.lngLat.lat));
    m.on("mousemove", (e: MapMouseEvent) => {
      const hits = m.queryRenderedFeatures(e.point, { layers: ["muni-fill"] });
      m.getCanvas().style.cursor = "crosshair";
      const slug = hits[0] ? String(hits[0].properties?.slug) : null;
      if (slug !== this.hover) {
        this.hover = slug;
        this.handlers.onHoverMuni(slug);
      }
    });
    m.getCanvas().addEventListener("mouseleave", () => {
      if (this.hover !== null) {
        this.hover = null;
        this.handlers.onHoverMuni(null);
      }
    });
  }

  /** Draw every candidate hexagon dimly and the matching ones in colour. */
  async setEvaluation(ev: Evaluation, allCandidates: string[]): Promise<void> {
    await this.ready;
    if (!this.allSet) {
      (this.map.getSource("all") as GeoJSONSource).setData({
        type: "FeatureCollection",
        features: allCandidates.map((id): Feature => ({ type: "Feature", properties: { id }, geometry: this.hex(id) })),
      });
      this.allSet = true;
    }
    const features: Feature[] = ev.matching.map((s) => ({
      type: "Feature",
      properties: { id: s.cell.id, score: s.score, y: Math.round(s.cell.yieldEligible!) },
      geometry: this.hex(s.cell.id),
    }));
    (this.map.getSource("match") as GeoJSONSource).setData({ type: "FeatureCollection", features });
  }

  async setView(view: View): Promise<void> {
    await this.ready;
    this.view = view;
    const m = this.map;
    m.setPaintProperty("match-fill", "fill-color", rampExpression(view === "yield" ? "y" : "score", ...(view === "yield" ? YIELD_DOMAIN : SCORE_DOMAIN)));
    const raster = view === "raster";
    // in the raster view the hexagons that pass the conditions are only outlined, so the yield underneath stays readable
    m.setPaintProperty("match-fill", "fill-opacity", raster ? 0 : 0.92);
    m.setPaintProperty("all-fill", "fill-opacity", raster ? 0 : 0.1);
    m.setPaintProperty("match-line", "line-color", raster ? INK : NIGHT);
    m.setPaintProperty("match-line", "line-opacity", raster ? 0.9 : 0.55);
    m.setPaintProperty("match-line", "line-width", raster ? ["interpolate", ["linear"], ["zoom"], 7, 0.5, 11, 1.4] : ["interpolate", ["linear"], ["zoom"], 7, 0.2, 11, 0.9]);
    if (this.rasters.has("yield")) m.setLayoutProperty("yield", "visibility", raster ? "visible" : "none");
  }

  get currentView(): View {
    return this.view;
  }

  has(raster: "yield" | "slope"): boolean {
    return this.rasters.has(raster);
  }

  /** Add or refresh an image-source raster (the yield picture or the slope shading). */
  async setRaster(kind: "yield" | "slope", img: RasterImage, visible: boolean): Promise<void> {
    await this.ready;
    const m = this.map;
    if (!this.rasters.has(kind)) {
      m.addSource(kind, { type: "image", url: img.url, coordinates: img.coordinates });
      m.addLayer(
        {
          id: kind,
          type: "raster",
          source: kind,
          layout: { visibility: visible ? "visible" : "none" },
          paint: { "raster-resampling": "nearest", "raster-fade-duration": 0, "raster-opacity": kind === "yield" ? 0.86 : 0.9 },
        },
        kind === "yield" ? "muni-dim" : "all-fill",
      );
      this.rasters.add(kind);
    } else {
      (m.getSource(kind) as ImageSource).updateImage({ url: img.url, coordinates: img.coordinates });
    }
  }

  async setOverlays(o: Overlays): Promise<void> {
    await this.ready;
    const vis = (b: boolean) => (b ? "visible" : "none");
    const m = this.map;
    for (const id of ["grid-line", "grid-sub"]) m.setLayoutProperty(id, "visibility", vis(o.grid));
    for (const id of ["prot-line", "prot-fill"]) m.setLayoutProperty(id, "visibility", vis(o.protectedAreas));
    for (const id of ["muni-line"]) m.setLayoutProperty(id, "visibility", vis(o.borders));
    m.setLayoutProperty("all-line", "visibility", vis(o.hexes));
    if (this.rasters.has("slope")) m.setLayoutProperty("slope", "visibility", vis(o.slope));
  }

  async setBase(mode: BaseMode): Promise<void> {
    await this.ready;
    this.base?.setMode(mode);
    // the yield picture is a little more see-through over satellite, so the ground shows through
    if (this.rasters.has("yield")) this.map.setPaintProperty("yield", "raster-opacity", mode === "sat" ? 0.62 : 0.86);
  }

  /** Highlight and fit a municipality, or the whole country when idx is null. */
  async setMuni(idx: number | null): Promise<void> {
    await this.ready;
    const slug = idx === null ? "" : this.muniSlugs[idx];
    this.map.setFilter("muni-dim", idx === null ? ["==", ["get", "slug"], ""] : ["!=", ["get", "slug"], slug]);
    this.map.setFilter("muni-sel", ["==", ["get", "slug"], slug]);
    let b: Bounds = COUNTRY;
    if (idx !== null) {
      const f = this.data.boundaries.features.find((x) => x.properties.slug === slug);
      if (f) b = geometryBounds(f.geometry);
    }
    const p = this.pad();
    this.map.fitBounds(b as LngLatBoundsLike, { padding: idx === null ? p : { top: p.top + 12, bottom: p.bottom + 12, left: p.left + 20, right: p.right + 20 }, duration: reduce() ? 0 : 1100, maxZoom: 11 });
  }

  async select(id: string | null): Promise<void> {
    await this.ready;
    (this.map.getSource("sel") as GeoJSONSource).setData(
      id ? { type: "FeatureCollection", features: [{ type: "Feature", properties: { id }, geometry: this.hex(id) }] } : emptyFc(),
    );
  }

  async setTop(sites: PickedSite[], onClick: (id: string) => void): Promise<void> {
    await this.ready;
    this.markers.forEach((mk) => mk.remove());
    this.markers = sites.map((s, i) => {
      const el = document.createElement("button");
      el.type = "button";
      el.className = "mk";
      el.textContent = String(i + 1);
      el.setAttribute("aria-label", `Mjesto ${i + 1}`);
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        onClick(s.id);
      });
      return new Marker({ element: el }).setLngLat([s.lon, s.lat]).addTo(this.map);
    });
  }

  /** Mark the spot the page is reading out (the read-out itself lives in a panel, see ui.ts). */
  async showProbe(lon: number, lat: number): Promise<void> {
    await this.ready;
    (this.map.getSource("probe") as GeoJSONSource).setData({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [lon, lat] } });
  }

  clearProbe(): void {
    (this.map.getSource("probe") as GeoJSONSource | undefined)?.setData(emptyFc());
  }

  flyTo(lat: number, lon: number, zoom = 10.5): void {
    this.map.easeTo({ center: [lon, lat], zoom: Math.max(this.map.getZoom(), zoom), duration: reduce() ? 0 : 900 });
  }

  resize(): void {
    this.map.resize();
  }
}
