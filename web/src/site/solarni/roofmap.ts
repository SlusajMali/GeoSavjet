// The roof calculator map: OpenFreeMap streets and names, our OSM footprints standing in 3D and coloured by the yearly kWh of the
// whole roof, everything outside the settlements dimmed. Tile servers are optional; our layers draw without them.
import { AttributionControl, Map as MapLibreMap, Marker, NavigationControl, type GeoJSONSource, type LayerSpecification, type MapMouseEvent, type StyleSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import "../../map/worker";
import { MAP_TEXT } from "../../map/basemap";
import { BASE_GLYPHS } from "./basemap";
import { ROOF_CLASSES, buildingsGeoJSON, loadMlOutlines, quantileBreaks, dimOutside, joinFootprints, type OfmPiece, type RoofBuilding, type RoofFile } from "./roofdata";
import type { FeatureCollection, MultiPolygon, Polygon } from "geojson";

const OFM = "https://tiles.openfreemap.org/planet";
const NIGHT = "#05090D";
const MELON = "#FC734D";
const INK = "#E8EEF3";
const COUNTRY: [number, number, number, number] = [18.43, 41.85, 20.36, 43.56];
const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export interface RoofMapHandlers {
  onPick(b: RoofBuilding): void;
  onHover(b: RoofBuilding | null, x: number, y: number): void;
  /** the view moved; the centre decides which municipality file to load */
  onMove(lon: number, lat: number, zoom: number): void;
  onBaseFail(): void;
  /** the class limits now used for the building colours (kWh per year) */
  onClasses(breaks: number[]): void;
}

const empty = (): FeatureCollection => ({ type: "FeatureCollection", features: [] });

const ofm = (id: string, layer: string, type: LayerSpecification["type"], extra: Record<string, unknown>): LayerSpecification =>
  ({ id: `of-${id}`, type, source: "ofm", "source-layer": layer, ...extra }) as LayerSpecification;

/** Step colours by the quantile limits of the buildings in view; melon for the chosen one, slate where we have no yield. */
function classColour(breaks: number[]): unknown {
  const step: unknown[] = ["step", ["get", "kwh"], ROOF_CLASSES[0]];
  breaks.forEach((b, i) => step.push(b, ROOF_CLASSES[Math.min(ROOF_CLASSES.length - 1, i + 1)]));
  return ["case", ["boolean", ["feature-state", "sel"], false], MELON, ["<", ["get", "kwh"], 0], "#3B4A57", breaks.length ? step : ROOF_CLASSES[2]];
}

export class RoofMap {
  readonly map: MapLibreMap;
  private file: RoofFile | null = null;
  private ml: FeatureCollection<Polygon | MultiPolygon, { i: number }> | null = null;
  private sel: string | null = null;
  private hov: string | null = null;
  /** buildings now drawn, by feature key */
  private drawn = new Map<string, RoofBuilding>();
  private joinT = 0;
  private ready: Promise<void>;
  private failed = false;
  private label: Marker | null = null;

  constructor(container: HTMLElement, private h: RoofMapHandlers) {
    const style: StyleSpecification = { version: 8, glyphs: BASE_GLYPHS, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": NIGHT } }] };
    this.map = new MapLibreMap({
      container,
      style,
      bounds: COUNTRY,
      maxBounds: [[17.6, 41.2], [21.2, 44.1]],
      minZoom: 7,
      maxZoom: 18.5,
      maxPitch: 65,
      attributionControl: false,
      locale: MAP_TEXT,
      cooperativeGestures: matchMedia("(pointer: coarse)").matches,
    });
    const m = this.map;
    m.addControl(new NavigationControl({ visualizePitch: true }), "top-right");
    m.addControl(new AttributionControl({ compact: true, customAttribution: "Zgrade: OpenStreetMap, Overture Maps, Microsoft (ODbL). Prinos: naš model po PVGIS-u" }), "top-right");
    this.ready = new Promise((res) => m.on("load", () => { this.setup(); res(); }));
    m.on("load", () => m.getContainer().querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show"));
  }

  private setup(): void {
    const m = this.map;
    m.on("error", (e) => {
      const id = (e as unknown as { sourceId?: string }).sourceId;
      if (!this.failed && id === "ofm") { this.failed = true; this.h.onBaseFail(); this.join(); }
    });
    m.addSource("ofm", { type: "vector", url: OFM, attribution: "OpenFreeMap, OpenMapTiles, OpenStreetMap contributors" });
    m.addSource("dim", { type: "geojson", data: empty() });
    m.addSource("roofs", { type: "geojson", data: empty(), promoteId: "key" });
    const roadW = (a: number, b: number) => ["interpolate", ["exponential", 1.6], ["zoom"], 12, a, 18, b];
    const layers: LayerSpecification[] = [
      ofm("wood", "landcover", "fill", { filter: ["==", ["get", "class"], "wood"], paint: { "fill-color": "#0A1F1B" } }),
      ofm("town", "landuse", "fill", { filter: ["in", ["get", "class"], ["literal", ["residential", "commercial", "industrial", "retail"]]], paint: { "fill-color": "#0E1A24" } }),
      ofm("water", "water", "fill", { paint: { "fill-color": "#0B2E45" } }),
      ofm("river", "waterway", "line", { paint: { "line-color": "#0B2E45", "line-width": 1.6 } }),
      ofm("road-min", "transportation", "line", { minzoom: 13, filter: ["in", ["get", "class"], ["literal", ["minor", "service", "track", "path"]]], paint: { "line-color": "#24394A", "line-width": roadW(0.4, 7) } }),
      ofm("road", "transportation", "line", { minzoom: 8, filter: ["in", ["get", "class"], ["literal", ["motorway", "trunk", "primary", "secondary", "tertiary"]]], paint: { "line-color": "#3A5A75", "line-width": roadW(0.8, 14) } }),
      // footprints are read from here and drawn by roof-ext with our numbers; this layer only makes the tiles carry them
      ofm("building-src", "building", "fill", { minzoom: 13, paint: { "fill-opacity": 0 } }),
      { id: "dim", type: "fill", source: "dim", paint: { "fill-color": NIGHT, "fill-opacity": 0.62 } },
      {
        id: "roof-ext",
        type: "fill-extrusion",
        source: "roofs",
        minzoom: 12,
        paint: {
          "fill-extrusion-color": classColour([]) as never,
          "fill-extrusion-height": ["get", "h"],
          "fill-extrusion-opacity": 0.94,
          "fill-extrusion-vertical-gradient": true,
        },
      },
      {
        id: "roof-line",
        type: "line",
        source: "roofs",
        minzoom: 14,
        paint: { "line-color": ["case", ["boolean", ["feature-state", "hov"], false], INK, "rgba(0,0,0,0)"], "line-width": 2 },
      },
      ofm("street-name", "transportation_name", "symbol", {
        minzoom: 15,
        layout: { "symbol-placement": "line", "text-field": ["coalesce", ["get", "name:latin"], ["get", "name"]], "text-font": ["Noto Sans Regular"], "text-size": 12 },
        paint: { "text-color": "#C9D6DF", "text-halo-color": NIGHT, "text-halo-width": 1.4 },
      }),
      ofm("place", "place", "symbol", {
        filter: ["in", ["get", "class"], ["literal", ["city", "town", "village", "suburb", "neighbourhood", "hamlet"]]],
        layout: { "text-field": ["coalesce", ["get", "name:latin"], ["get", "name"]], "text-font": ["Noto Sans Bold"], "text-size": ["interpolate", ["linear"], ["zoom"], 9, 12, 15, 16], "text-max-width": 8 },
        paint: { "text-color": INK, "text-halo-color": NIGHT, "text-halo-width": 2 },
      }),
    ];
    for (const l of layers) m.addLayer(l);

    m.on("mousemove", "roof-ext", (e) => {
      const id = e.features?.[0]?.id as string | undefined;
      this.hover(id ?? null);
      m.getCanvas().style.cursor = "pointer";
      const b = id === undefined ? null : this.drawn.get(id) ?? null;
      this.h.onHover(b, e.point.x, e.point.y);
    });
    m.on("mouseleave", "roof-ext", () => { this.hover(null); m.getCanvas().style.cursor = ""; this.h.onHover(null, 0, 0); });
    m.on("click", (e: MapMouseEvent) => {
      const hit = m.queryRenderedFeatures(e.point, { layers: ["roof-ext"] })[0];
      const b = hit ? this.drawn.get(hit.id as string) ?? null : null;
      if (b) { this.select(b.id); this.h.onPick(b); }
    });
    m.on("moveend", () => { const c = m.getCenter(); this.h.onMove(c.lng, c.lat, m.getZoom()); this.joinLater(); });
    m.on("sourcedata", (e) => { if (e.sourceId === "ofm" && e.isSourceLoaded) this.joinLater(); });
  }

  private lastBreaks = "";
  /** Quantile classes of the buildings in view, so the colours always split what is on screen. */
  private classify(): void {
    const view = this.map.getBounds();
    const kwh: number[] = [];
    for (const b of this.drawn.values()) if (b.kwh !== null && view.contains([b.lon, b.lat])) kwh.push(b.kwh);
    const br = quantileBreaks(kwh);
    const key = br.join(",");
    if (key === this.lastBreaks) return;
    this.lastBreaks = key;
    this.map.setPaintProperty("roof-ext", "fill-extrusion-color", classColour(br) as never);
    this.h.onClasses(br);
  }

  private hover(id: string | null): void {
    if (id === this.hov) return;
    if (this.hov !== null) this.map.setFeatureState({ source: "roofs", id: this.hov }, { hov: false });
    this.hov = id;
    if (id !== null) this.map.setFeatureState({ source: "roofs", id }, { hov: true });
  }

  select(id: string | null): void {
    if (this.sel !== null) this.map.setFeatureState({ source: "roofs", id: this.sel }, { sel: false });
    this.sel = id;
    if (id !== null) this.map.setFeatureState({ source: "roofs", id }, { sel: true });
  }

  async setMask(mask: FeatureCollection<Polygon | MultiPolygon>): Promise<void> {
    await this.ready;
    (this.map.getSource("dim") as GeoJSONSource).setData(dimOutside(mask, [17.6, 41.2, 21.2, 44.1]));
  }

  async setRoofs(f: RoofFile): Promise<void> {
    await this.ready;
    if (this.file?.slug === f.slug) return;
    this.file = f;
    this.ml = null;
    this.sel = null;
    this.hov = null;
    this.join();
    // outlines of the ML rows come after the first draw; without them those buildings simply are not drawn
    void loadMlOutlines(f.slug).then((fc) => { if (this.file === f) { this.ml = fc; this.join(); } }, () => {});
  }

  private joinLater(): void {
    clearTimeout(this.joinT);
    this.joinT = window.setTimeout(() => this.join(), 220);
  }

  /** Real OSM polygons from the OpenFreeMap tiles in view, joined to our rows; rectangles from our rows when the tiles are missing. */
  private join(): void {
    if (!this.file) return;
    const m = this.map;
    const pieces: OfmPiece[] = [];
    if (m.getZoom() >= 13)
      for (const f of m.querySourceFeatures("ofm", { sourceLayer: "building" })) {
        const g = f.geometry;
        const polys = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
        for (const rings of polys) pieces.push({ id: f.id, rings, height: Number(f.properties?.render_height) || undefined });
      }
    let fc;
    if (pieces.length) {
      const j = joinFootprints(pieces, this.file.buildings);
      fc = j.fc;
      this.drawn = j.buildings;
    } else if (this.failed) {
      fc = buildingsGeoJSON(this.file);
      this.drawn = new Map(this.file.buildings.map((b) => [b.id, b]));
    } else if (this.ml) {
      fc = empty();
      this.drawn = new Map();
    } else return;
    if (this.ml && !(this.failed && !pieces.length)) {
      for (const o of this.ml.features) {
        const b = this.file.buildings[o.properties.i];
        if (!b) continue;
        this.drawn.set(b.id, b);
        const polys = o.geometry.type === "Polygon" ? [o.geometry.coordinates] : o.geometry.coordinates;
        for (const rings of polys) fc.features.push({ type: "Feature", properties: { key: b.id, h: b.h, kwh: b.kwh ?? -1, kind: b.kind }, geometry: { type: "Polygon", coordinates: rings } });
      }
    }
    (m.getSource("roofs") as GeoJSONSource).setData(fc);
    this.classify();
    if (this.sel && this.drawn.has(this.sel)) m.setFeatureState({ source: "roofs", id: this.sel }, { sel: true });
  }

  get loaded(): string | null {
    return this.file?.slug ?? null;
  }

  /** Fly to a place; the camera tilts so the houses stand up. */
  flyTo(lon: number, lat: number, zoom = 16): void {
    this.map.flyTo({ center: [lon, lat], zoom, pitch: 55, bearing: -15, duration: reduce() ? 0 : 1600, essential: true });
  }

  fitBounds(b: [number, number, number, number]): void {
    this.map.fitBounds(b, { padding: 40, pitch: 35, duration: reduce() ? 0 : 1400 });
  }

  /** The name of the chosen place, pinned on the map in the accent colour. */
  setLabel(text: string | null, lon = 0, lat = 0): void {
    this.label?.remove();
    this.label = null;
    const placeFilter = ["in", ["get", "class"], ["literal", ["city", "town", "village", "suburb", "neighbourhood", "hamlet"]]];
    // the chosen name is drawn once, in the accent colour, not twice
    void this.ready.then(() => this.map.setFilter("of-place", (text ? ["all", placeFilter, ["!=", ["coalesce", ["get", "name:latin"], ["get", "name"]], text]] : placeFilter) as never));
    if (!text) return;
    const el = document.createElement("span");
    el.className = "rc-nm";
    el.textContent = text;
    el.title = text;
    this.label = new Marker({ element: el, anchor: "bottom", offset: [0, -14] }).setLngLat([lon, lat]).addTo(this.map);
  }

  /** Buildings in view, brightest roof first (for "Naredna kuća"). */
  inView(): RoofBuilding[] {
    const b = this.map.getBounds();
    return [...this.drawn.values()].filter((x) => x.kwh !== null && b.contains([x.lon, x.lat])).sort((a, c) => (c.kwh ?? 0) - (a.kwh ?? 0));
  }

  resize(): void {
    this.map.resize();
  }
}
