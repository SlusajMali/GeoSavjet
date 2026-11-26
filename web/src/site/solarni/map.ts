// MapLibre map for the Solarni page. Our own layers are added first and never depend on a tile server; the free basemap (basemap.ts)
// is slipped underneath afterwards, so a failed tile request leaves every layer of ours drawn.
import {
  type ExpressionSpecification,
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
import type { CanvasSource } from "maplibre-gl";
import { geometryBounds, type Bounds } from "../../analysis/bounds";
import { MAP_TEXT } from "../../map/basemap";
import { BASE_GLYPHS, DEFAULT_BASE, attachBasemap, type BaseHandle, type BaseMode } from "./basemap";
import type { SolarData } from "./data";
import type { PickedSite } from "./model";
import type { RasterImage } from "./yieldRaster";

export interface Overlays {
  /** municipality borders */
  borders: boolean;
  protectedAreas: boolean;
  grid: boolean;
  slope: boolean;
  /** outline of every candidate hexagon (the analysis grid, off by default) */
  hexes: boolean;
  /** 100 m yield picture, translucent */
  yield: boolean;
  /** the cells that pass the conditions, with the wave */
  lit: boolean;
  /** ESA WorldCover classes */
  cover: boolean;
  /** OSM building footprints (zoom 13 and closer) */
  buildings: boolean;
}

export const defaultOverlays = (): Overlays => ({ borders: true, protectedAreas: false, grid: false, slope: false, hexes: false, yield: true, lit: true, cover: false, buildings: false });

const wide = () => matchMedia("(width > 1000px)").matches;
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
  private muniSlugs: string[];
  private base: BaseHandle | null = null;
  private mode: BaseMode = DEFAULT_BASE;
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
    this.map.addControl(new AttributionControl({ compact: true, customAttribution: "Podaci: OpenStreetMap, ESA WorldCover, Copernicus DEM, PVGIS" }), "bottom-right");
    this.map.on("load", () => this.map.getContainer().querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show"));
    this.ready = new Promise((res) =>
      this.map.on("load", () => {
        this.setup();
        res();
      }),
    );
  }

  private pad() {
    // the map runs under the glass column on wide screens, so the camera keeps clear of it
    const col = document.querySelector<HTMLElement>(".pl-col")?.offsetWidth ?? 0;
    return wide() ? { top: 64, bottom: 70, left: 300, right: 70 + col } : { top: 60, bottom: 24, left: 16, right: 16 };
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
    m.addSource("foot", { type: "geojson", data: emptyFc() });
    m.addSource("prot", { type: "geojson", data: d.protectedGeo });
    m.addSource("grid", { type: "geojson", data: d.gridGeo });
    m.addSource("probe", { type: "geojson", data: emptyFc() });

    // fill-opacity is tiny but not zero: the layer is only there so the pointer can tell which opština it is over
    m.addLayer({ id: "muni-fill", type: "fill", source: "munis", paint: { "fill-color": NIGHT, "fill-opacity": 0.01 } });
    m.addLayer({ id: "muni-dim", type: "fill", source: "munis", filter: ["==", ["get", "slug"], ""], paint: { "fill-color": NIGHT, "fill-opacity": 0.62 } });
    m.addLayer({ id: "all-line", type: "line", source: "all", layout: { visibility: "none" }, paint: { "line-color": INK, "line-opacity": 0.28, "line-width": 0.6 } });
    m.addLayer({ id: "prot-fill", type: "fill", source: "prot", layout: { visibility: "none" }, paint: { "fill-color": GREEN, "fill-opacity": 0.14 } });
    m.addLayer({ id: "prot-line", type: "line", source: "prot", layout: { visibility: "none" }, paint: { "line-color": GREEN, "line-width": 1.4, "line-dasharray": [3, 2] } });
    m.addLayer({ id: "grid-line", type: "line", source: "grid", filter: ["all", ["!=", ["get", "kind"], "substation"], ["!=", ["get", "kind"], "minor_line"]], layout: { visibility: "none" }, paint: { "line-color": INK, "line-opacity": 0.75, "line-width": ["interpolate", ["linear"], ["zoom"], 7, 0.6, 12, 1.6] } });
    m.addLayer({ id: "grid-sub", type: "circle", source: "grid", filter: ["==", ["get", "kind"], "substation"], layout: { visibility: "none" }, paint: { "circle-radius": 3, "circle-color": NIGHT, "circle-stroke-color": INK, "circle-stroke-width": 1.4 } });
    m.addLayer({ id: "muni-line", type: "line", source: "munis", paint: { "line-color": BLUE, "line-width": 1, "line-opacity": 0.85 } });
    m.addLayer({ id: "muni-sel", type: "line", source: "munis", filter: ["==", ["get", "slug"], ""], paint: { "line-color": INK, "line-width": 2.2 } });
    // site footprints: real edges of the lit 100 m cells, no fill. A dark halo keeps them readable on the satellite picture.
    const fw = (a: number, b: number): ExpressionSpecification => ["interpolate", ["linear"], ["zoom"], 8, a, 13, b];
    m.addLayer({ id: "foot-halo", type: "line", source: "foot", paint: { "line-color": NIGHT, "line-opacity": 0.8, "line-width": fw(2.4, 4.4) }, layout: { "line-cap": "square" } });
    m.addLayer({ id: "foot-top", type: "line", source: "foot", filter: ["==", ["get", "sel"], 0], paint: { "line-color": INK, "line-width": fw(1, 1.8) }, layout: { "line-cap": "square" } });
    m.addLayer({ id: "foot-sel", type: "line", source: "foot", filter: ["==", ["get", "sel"], 1], paint: { "line-color": MELON, "line-width": fw(1.6, 2.8) }, layout: { "line-cap": "square" } });
    m.addLayer({ id: "probe", type: "circle", source: "probe", paint: { "circle-radius": 5, "circle-color": MELON, "circle-stroke-color": NIGHT, "circle-stroke-width": 2 } });

    // the free basemap goes in last, under everything above; if it fails the page says so and carries on
    try {
      this.base = attachBasemap(m, "muni-fill", this.mode, this.handlers.onBaseFail);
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

  /** The analysis grid as outlines only (the optional "Mreža šestouglova" layer). */
  async setHexes(allCandidates: string[]): Promise<void> {
    await this.ready;
    if (this.allSet) return;
    (this.map.getSource("all") as GeoJSONSource).setData({
      type: "FeatureCollection",
      features: allCandidates.map((id): Feature => ({ type: "Feature", properties: { id }, geometry: this.hex(id) })),
    });
    this.allSet = true;
  }

  /** Real footprints (lit-cell edges) of the top sites and the selected one. */
  async setFootprints(fc: FeatureCollection): Promise<void> {
    await this.ready;
    (this.map.getSource("foot") as GeoJSONSource).setData(fc);
  }

  has(raster: "yield" | "slope" | "cover"): boolean {
    return this.rasters.has(raster);
  }

  /** Add or refresh an image-source raster (the yield picture or the slope shading). */
  async setRaster(kind: "yield" | "slope" | "cover", img: RasterImage, visible: boolean): Promise<void> {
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
          paint: { "raster-resampling": "nearest", "raster-fade-duration": 0, "raster-opacity": kind === "yield" ? (this.mode === "sat" ? 0.5 : 0.56) : kind === "cover" ? 0.6 : 0.9 },
        },
        kind === "slope" ? "all-line" : "muni-dim",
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
    if (this.rasters.has("yield")) m.setLayoutProperty("yield", "visibility", vis(o.yield));
    if (this.rasters.has("cover")) m.setLayoutProperty("cover", "visibility", vis(o.cover));
    if (m.getLayer("lit")) m.setLayoutProperty("lit", "visibility", vis(o.lit));
    this.base?.setBuildings(o.buildings);
  }

  /** Show the canvas of lit cells as a map layer (updated by LitWave). */
  async setLitCanvas(canvas: HTMLCanvasElement, coordinates: RasterImage["coordinates"], visible: boolean): Promise<void> {
    await this.ready;
    const m = this.map;
    if (m.getSource("lit")) return;
    m.addSource("lit", { type: "canvas", canvas, coordinates, animate: false });
    m.addLayer({ id: "lit", type: "raster", source: "lit", layout: { visibility: visible ? "visible" : "none" }, paint: { "raster-resampling": "nearest", "raster-fade-duration": 0, "raster-opacity": 0.95 } }, "muni-dim");
  }

  /** Poll the canvas only while the wave is moving. */
  litPlay(on: boolean): void {
    const src = this.map.getSource("lit") as CanvasSource | undefined;
    if (!src) return;
    if (on) src.play();
    else src.pause();
    this.map.triggerRepaint();
  }

  async setBase(mode: BaseMode): Promise<void> {
    this.mode = mode;
    await this.ready;
    this.base?.setMode(mode);
    // the yield picture is a little more see-through over satellite, so the ground shows through
    if (this.rasters.has("yield")) this.map.setPaintProperty("yield", "raster-opacity", mode === "sat" ? 0.5 : 0.56);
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
