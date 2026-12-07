import { Map as MapLibreMap, Marker, type GeoJSONSourceSpecification, type ImageSource } from "maplibre-gl";
import { crops as CROP_CONFIG } from "../../../data-prep/config/crops.json";
import type { CropConfig } from "../analysis/advice";
import { geometryBounds, inGeometry, neighbourSlugs, type Bounds } from "../analysis/bounds";
import { cornersLonLat, labelZones, lonLatToCell, NODATA, type GridInfo } from "../analysis/grid";
import { pickTopZones, type TopZone } from "../analysis/topzones";
import { matchListedZone, preferListedClass, zonePolygon, zoneStats, type ZoneStats } from "../analysis/zones";
import type { GeoContext } from "../agent/geo";
import type { Advisory, Boundaries } from "../data/extras";
import { isV2Result, loadClasses, loadClassGrids, loadFrostCap, loadBuilt, loadMaskV2, loadMunicipality, loadPublicGreen, type MunicipalityResult, type Source, type SuitabilityIndex } from "../data/suitability";
import { cellFacts, isExcluded, labelClassZones, mainLimiting } from "../analysis/classes";
import { whereIn, whomAcc } from "../analysis/bestarea";
import { cellText, classAreaLine, classBand, EXCLUDED_LINE, limitingLine, excludedWhy, MASK_LABELS, municipalityClassLine, ratingRows } from "../explain/classes";
import { classCss, classesToRgba, downsampleClasses, NEIGHBOUR_ALPHA } from "../map/overlay";
import { suitableShare } from "../analysis/resultadvice";
import { cropAfterZa, factorRows, nearKm, noZonesLine } from "../explain/templates";
import { doLines, limitLine, panelVerdict } from "../explain/resultadvice";
import { topPlaceTexts, type TopPlaceText } from "../explain/topzones";
import { fetchOutlook, searchPlaces, type Place } from "../map/api";
import { nearestPlaceName } from "../map/placename";
import { addMapTilerLogo, basemapStyle, MAP_TEXT, parcelMaxZoom, parcelStartZoom, setSatellite } from "../map/basemap";
import { scoresToRgba } from "../map/overlay";
import { $, EASE_OUT, h, prefersReducedMotion } from "./dom";
import { SAVED_EMPTY } from "../explain/parcel";
import { parcelBlock, saveParcel, staleParcelBlock } from "./parcel";
import { advicePanel, cancelAdvice } from "./advice-panel";
import { kakoZnamo } from "./kakoznamo";
import { cancelSpotWeek, pointCard, pointCardV2, weatherBlock, zoneCard, type ZoneV2 } from "./popup";
import { kakoCrop } from "./kakoznamo";
import { EMPTY_PHOTO, REGION_PHOTO, regionOf } from "./regions";

const GOOD = 60; // same threshold the Python build uses for zones
/** Zones smaller than this are not counted in the headline (they stay visible on the map). Provisional. */
const MIN_HEADLINE_ZONE_M2 = 10_000;
const COUNTRY: Bounds = [18.4, 41.8, 20.4, 43.6];

export type Mode = "areas" | "parcel";

export interface PrepareHooks {
  /** a real stage finished: 1 data and zones, 2 overlay painted, 3 target view idle, 4 overview idle (ready) */
  stage(n: number): void;
  cancelled(): boolean;
}

interface Deps {
  source: Source;
  index: SuitabilityIndex;
  boundaries: Boundaries;
  advisory: Advisory;
  /** "Pogledaj opštinu X" in the nema rezultata state */
  onChangeMunicipality: (slug: string) => void;
  /** "Otvori Moju parcelu" on a saved parcel's card */
  onOpenParcel?: (id: string) => void;
}

const idle = (m: MapLibreMap, ms: number) =>
  new Promise<void>((resolve) => {
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    m.once("idle", finish);
    setTimeout(finish, ms); // tiles are optional: never wait for them for long
  });

export function createResultView(deps: Deps) {
  const section = $("#rezultat");
  const card = $("#card");
  const tools = $("#res-tools");
  const legend = $("#res-legend");
  const coarse = matchMedia("(pointer: coarse)").matches;
  // phones fold the legend into a "Legenda" button (poljoprivreda.css, 600 px), so it does not cover the numbered places;
  // desktop keeps it open and never shows the button
  const legendBtn = legend.querySelector<HTMLButtonElement>(".lg-t");
  const phoneLegend = matchMedia("(max-width: 600px)");
  const setLegend = (open: boolean) => {
    legend.classList.toggle("open", open);
    legendBtn?.setAttribute("aria-expanded", String(open));
  };
  setLegend(!phoneLegend.matches);
  // v1 legend (static HTML) kept for the flag-off page; model v2 swaps in the class rows (approved screen v2-legenda)
  const legendBody = legend.querySelector<HTMLElement>(".lg-b")!;
  const v1Legend = [...legendBody.childNodes].map((n) => n.cloneNode(true));
  // [class, index] swatches per legend row (overlay CLASS_RAMP): vrlo pogodno shows its orange and yellow steps, its amber top step is "najbolje"
  const CLASS_ROWS: [[number, number][], string][] = [[[[1, 95]], "najbolje"], [[[1, 85], [1, 0]], "vrlo pogodno"], [[[2, 0]], "pogodno uz ograničenja"], [[[3, 0]], "manje pogodno"]];
  function setLegendBody(v2CropId: string | null) {
    if (!v2CropId) { legendBody.replaceChildren(...v1Legend.map((n) => n.cloneNode(true))); return; }
    legendBody.replaceChildren(
      h("b", { text: `Pogodnost za ${cropAfterZa(v2CropId)}` }),
      h("div", { class: "sw cls mono" },
        ...CLASS_ROWS.map(([sw, t]) => h("span", {}, ...sw.map(([c, v]) => { const i = h("i"); i.style.background = classCss(c, v)!; return i; }), t)),
        h("span", {}, h("i", { class: "none" }), "bez boje: nepogodno ili bez ocjene")),
      h("p", { class: "lg-n", text: "Brojevi su najbolja područja. Kliknite bilo gdje na karti da vidite šta tamo najviše ograničava." }),
    );
  }
  phoneLegend.addEventListener("change", () => setLegend(!phoneLegend.matches));
  legendBtn?.addEventListener("click", () => setLegend(!legend.classList.contains("open")));

  let map: MapLibreMap | null = null;
  let loaded: Promise<void> | null = null;
  let imageUrl: string | null = null;
  let marker: Marker | null = null;

  let result: MunicipalityResult | null = null;
  // late-frost cap of the crop (breskva since 2026-11-19) and where it lowered the score (% of years, 0 = not capped)
  let frostCap: { key: string; min_share: number; max_score: number } | null = null;
  let frostGrid: Uint8Array | null = null;
  let publicGrid: Uint8Array | null = null; // 1 = public green, cut out of the scores
  let builtGrid: Uint8Array | null = null; // 1 = building or built-up land, cut out of the scores
  /** model v2 grids (class, limiting, mask reason and label); null on a v1 result */
  let v2: { classes: Uint8Array; limiting: Uint8Array; reason?: Uint8Array; label?: Uint8Array; canyon?: Uint8Array; excluded: boolean } | null = null;
  let labels: Int32Array = new Int32Array(0);
  let stats: ZoneStats[] = [];
  let cropLabel = "";
  let slug = "";
  let empty = false;
  let target: Bounds = COUNTRY;
  let selectedZone: { stat: ZoneStats; zone: ReturnType<typeof matchListedZone> } | null = null;
  const prefs = { sat: true, zones: true, borders: true };
  // "Pronađi mi najbolja područja": the numbered places, their markers and list rows (empty in parcel mode)
  let top: TopZone[] = [];
  let topMarkers: Marker[] = [];
  let topShown = false;
  let topTexts: TopPlaceText[] = [];
  const topBox = $("#res-top");
  const mapTag = $("#res-tag");

  const name = (s: string) => deps.boundaries.features.find((f) => f.properties.slug === s)?.properties.name ?? s;
  const feature = (s: string) => deps.boundaries.features.find((f) => f.properties.slug === s);

  function ensureMap(): Promise<void> {
    if (loaded) return loaded;
    map = new MapLibreMap({
      container: "result-map",
      style: basemapStyle({ satellite: true, parcel: true }), // MapTiler only shows in parcel mode (setSatellite)
      bounds: COUNTRY,
      maxBounds: [[COUNTRY[0] - 0.4, COUNTRY[1] - 0.4], [COUNTRY[2] + 0.4, COUNTRY[3] + 0.4]], // the country plus a margin of neighbours: no zoom-out to the globe, no world tiles
      minZoom: 6,
      cooperativeGestures: coarse,
      locale: MAP_TEXT,
      dragRotate: false,
      maxPitch: 0,
      attributionControl: { compact: true, customAttribution: "Granice: OpenStreetMap (ODbL)" },
    });
    const m = map;
    addMapTilerLogo(m, false);
    m.on("click", onMapClick);
    // phone layout (poljoprivreda.css, 900 px): MapLibre opens the compact credits at first, and three lines of them cover the
    // legend and the lower markers. Start them folded; the "i" button opens them, every source stays credited.
    if (matchMedia("(max-width: 900px)").matches) {
      const fold = () => {
        const a = m.getContainer().querySelector(".maplibregl-ctrl-attrib.maplibregl-compact-show");
        if (!a) return;
        a.classList.remove("maplibregl-compact-show");
        a.removeAttribute("open");
        m.off("sourcedata", fold);
      };
      m.on("sourcedata", fold);
    }
    new ResizeObserver(() => m.resize()).observe($("#res-map-box"));
    // "style.load", not "load": "load" also waits for every basemap tile, and the tiles are optional.
    loaded = new Promise((resolve) => m.once("style.load", () => {
      m.addSource("muni", { type: "geojson", data: deps.boundaries as unknown as GeoJSONSourceSpecification["data"] });
      const none = ["==", ["get", "slug"], ""] as never;
      m.addLayer({ id: "muni-dim", type: "fill", source: "muni", paint: { "fill-color": "#02070A", "fill-opacity": 0.62 } }, "places");
      m.addLayer({ id: "muni-sel-fill", type: "fill", source: "muni", filter: none, paint: { "fill-color": "#E8EEF3", "fill-opacity": 0.16 } }, "places");
      m.addLayer({ id: "muni-near-fill", type: "fill", source: "muni", filter: none, paint: { "fill-color": "#0297DE", "fill-opacity": 0.38 } }, "places");
      m.addLayer({ id: "muni-line", type: "line", source: "muni", paint: { "line-color": "#E8EEF3", "line-width": 1.8 } }, "places");
      m.addLayer({ id: "muni-sel-line", type: "line", source: "muni", filter: none, paint: { "line-color": "#E8EEF3", "line-width": 2 } }, "places");
      m.addLayer({ id: "muni-near-line", type: "line", source: "muni", filter: none, paint: { "line-color": "#FC734D", "line-width": 2.2 } }, "places");
      resolve();
    }));
    return loaded;
  }

  let paintSeq = 0;
  async function paint(selected: number): Promise<void> {
    if (!result || !map) return;
    const seq = ++paintSeq;
    const t0 = performance.now();
    const canvas = document.createElement("canvas");
    canvas.width = result.width;
    canvas.height = result.height;
    canvas.getContext("2d")!.putImageData(new ImageData(v2 ? classesToRgba(v2.classes, result.scores, labels, selected) : scoresToRgba(result.scores, labels, selected), result.width, result.height), 0, 0);
    performance.measure("gs-paint", { start: t0 }); // DevTools Performance panel: grid to pixels, main thread
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok));
    if (!blob || seq !== paintSeq) return; // a newer paint started meanwhile: only the latest picture goes on the map
    // two paints can overlap (close card, then select): free the old picture only after MapLibre has had time to decode the new one,
    // otherwise it fails with "The source image could not be decoded" and the highlight never shows
    const old = imageUrl;
    if (old) setTimeout(() => URL.revokeObjectURL(old), 4000);
    imageUrl = URL.createObjectURL(blob);
    const coordinates = cornersLonLat(result);
    const existing = map.getSource("scores") as ImageSource | undefined;
    if (existing) {
      existing.updateImage({ url: imageUrl, coordinates });
    } else {
      map.addSource("scores", { type: "image", url: imageUrl, coordinates });
      map.addLayer({ id: "scores", type: "raster", source: "scores", paint: { "raster-resampling": "nearest", "raster-fade-duration": 0 } }, "muni-line");
    }
    applyPrefs();
  }

  /** Layer switches on the map (satellite, zones, borders) plus the empty state, which never shows the zone layer. */
  function applyPrefs() {
    const m = map;
    if (!m || !m.getLayer("muni-line")) return;
    setSatellite(m, prefs.sat, mode === "parcel");
    m.setMaxZoom(mode === "parcel" ? parcelMaxZoom() : 22); // parcel maps stop where the imagery still looks clear
    if (m.getLayer("scores")) m.setLayoutProperty("scores", "visibility", prefs.zones && !empty ? "visible" : "none");
    for (const n of nbs) if (m.getLayer(`nb-${n.slug}`)) m.setLayoutProperty(`nb-${n.slug}`, "visibility", prefs.zones && !empty ? "visible" : "none");
    for (const id of ["muni-line", "muni-sel-line", "muni-near-line"]) m.setLayoutProperty(id, "visibility", prefs.borders ? "visible" : "none");
  }

  /** result: dim everything outside the municipality. empty: a plain country map with the municipality and the nearest one marked. */
  function applyState(s: string, nearest: string | null) {
    const m = map!;
    const eq = (v: string | null) => ["==", ["get", "slug"], v ?? ""] as never;
    marker?.remove();
    marker = null;
    if (!empty) {
      m.setFilter("muni-dim", ["!=", ["get", "slug"], s] as never);
      m.setPaintProperty("muni-dim", "fill-color", "#02070A");
      m.setPaintProperty("muni-dim", "fill-opacity", 0.62);
      m.setFilter("muni-line", eq(s));
      m.setPaintProperty("muni-line", "line-color", "#E8EEF3");
      m.setPaintProperty("muni-line", "line-width", 1.8);
      m.setFilter("muni-sel-fill", eq(null));
      m.setFilter("muni-sel-line", eq(null));
      m.setFilter("muni-near-fill", eq(null));
      m.setFilter("muni-near-line", eq(null));
    } else {
      m.setFilter("muni-dim", null as never);
      m.setPaintProperty("muni-dim", "fill-color", "#0B1822");
      m.setPaintProperty("muni-dim", "fill-opacity", 0.96);
      m.setFilter("muni-line", null as never);
      m.setPaintProperty("muni-line", "line-color", "#0297DE");
      m.setPaintProperty("muni-line", "line-width", 1);
      m.setFilter("muni-sel-fill", eq(s));
      m.setFilter("muni-sel-line", eq(s));
      m.setFilter("muni-near-fill", eq(nearest));
      m.setFilter("muni-near-line", eq(nearest));
      const el = h("p", { class: "tag mono", text: `${name(s).toUpperCase()} · NEMA POGODNIH` });
      const [w, so, e, n] = geometryBounds(feature(s)!.geometry);
      marker = new Marker({ element: el, anchor: "right", offset: [-14, 0] }).setLngLat([(w + e) / 2, (so + n) / 2]).addTo(m);
    }
    applyPrefs();
  }

  function selectZone(label: number, lngLat?: { lng: number; lat: number }, fit?: Bounds, pointScore?: number | null) {
    if (!result || label <= 0) return;
    const stat = stats[label - 1];
    const zone = matchListedZone(stat, result.zones);
    selectedZone = { stat, zone };
    const at0 = lngLat ?? { lng: stat.centroid[0], lat: stat.centroid[1] };
    showCard(zoneCard({
      place: name(slug), cropLabel, cropId, crop: (CROP_CONFIG as unknown as Record<string, CropConfig>)[cropId] ?? {}, areaM2: stat.area_m2, meanScore: stat.meanScore, zone, pointScore,
      frostCap: frostCap ?? undefined, spot: { lon: at0.lng, lat: at0.lat }, // one spot never loads twice: "Imam svoju parcelu" shows the advice panel, which reads the week itself
      panel: mode === "parcel", slug, zoneShape: zonePolygon(result, labels, label), v2: v2 ? zoneV2(stat, lngLat) : undefined,
      // "Imam svoju parcelu" also has the Moja parcela block under the card
      onSave: () => { const id = saveParcel(cropId, slug, at0.lng, at0.lat); if (id) deps.onOpenParcel?.(id); return id !== null; },
    }, closeCard));
    void paint(label);
    markTop(top.find((t) => t.stat.label === label)?.rank ?? 0);
    if (fit) flyToZone(fit);
    else flyToCard(at0);
  }

  /** class words, factor names, the clicked cell's class and label, the municipality's class areas (v2 zone card) */
  function zoneV2(stat: ZoneStats, at?: { lng: number; lat: number }): ZoneV2 {
    const f = at && v2 ? cellFacts(result!, { scores: result!.scores, classes: v2.classes, limiting: v2.limiting, reason: v2.reason, label: v2.label }, at.lng, at.lat) : null;
    const lab = f ? MASK_LABELS[f.label] : undefined;
    return {
      criteria: deps.index.criteria,
      zoneCls: stat.cls,
      pointCls: f?.cls || undefined,
      cellLines: lab ? [`${lab.charAt(0).toUpperCase()}${lab.slice(1)}.`] : [],
      areaLine: municipalityClassLine(name(slug), result!.summary),
    };
  }

  /** a numbered place from the list or its marker: fit the zone into the free part of the map and open its card */
  function focusTop(t: TopZone) {
    showTopMarkers(); // in case the arrival flight was skipped
    selectZone(t.stat.label, { lng: t.anchor[0], lat: t.anchor[1] }, t.bbox);
  }

  function flyToZone(b: Bounds) {
    if (!map) return;
    const phone = matchMedia("(max-width: 900px)").matches; // the phone card is full screen, the map waits behind it
    const pad = 56;
    map.fitBounds(b, {
      padding: { top: pad, bottom: pad, left: pad, right: phone || card.hidden ? pad : card.offsetWidth + pad },
      maxZoom: 13.5,
      duration: prefersReducedMotion() ? 0 : 900,
      essential: false,
    });
  }

  /** the selected place: marker and list row turn cantaloupe; 0 clears */
  function markTop(rank: number) {
    topMarkers.forEach((m, k) => m.getElement().classList.toggle("on", k + 1 === rank));
    topBox.querySelectorAll<HTMLButtonElement>("button[data-rank]").forEach((b) => {
      if (Number(b.dataset.rank) === rank) b.setAttribute("aria-current", "true");
      else b.removeAttribute("aria-current");
    });
  }

  function clearTopMarkers() {
    topMarkers.forEach((m) => m.remove());
    topMarkers = [];
    topShown = false;
  }

  /** numbered markers (dataviz: night square with an ink ring, readable over the blue-to-peach ramp, the sand tier and the photo) */
  function drawTopMarkers() {
    clearTopMarkers();
    if (!map) return;
    topMarkers = top.map((t) => {
      const el = h("button", { class: "zmk pre", attrs: { type: "button", "aria-label": `Mjesto ${t.rank}: ${topTexts[t.rank - 1].meta}` } },
        h("span", { class: "zmk-in" }, h("b", { text: String(t.rank) }), h("i")));
      el.addEventListener("click", (e) => { e.stopPropagation(); focusTop(t); });
      return new Marker({ element: el, anchor: "bottom", offset: [0, 6] }).setLngLat(t.anchor).addTo(map!);
    });
  }

  /** markers drop in once the flight has landed: 220 ms each, 50 ms apart (reduced motion: a plain fade) */
  function showTopMarkers() {
    if (topShown) return;
    topShown = true;
    const still = prefersReducedMotion();
    topMarkers.forEach((m, k) => {
      const el = m.getElement();
      el.classList.remove("pre");
      const inner = el.querySelector<HTMLElement>(".zmk-in")!;
      const frames: Keyframe[] = still
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [{ opacity: 0, transform: "translateY(-8px)" }, { opacity: 1, transform: "translateY(0)" }];
      inner.animate(frames, { duration: still ? 160 : 220, easing: EASE_OUT, delay: still ? 0 : k * 50, fill: "backwards" });
    });
  }

  const textInput = (t: TopZone) => {
    const z = result ? matchListedZone(t.stat, result.zones) : null;
    return { areaM2: t.stat.area_m2, meanScore: t.stat.meanScore, factors: z?.factor_means ?? null, confidence: z?.confidence ?? null, anchor: t.anchor,
      ...(v2 ? { cls: t.stat.cls ?? null, limiting: z?.limiting ?? null, ratings: z?.rating_means ?? null } : {}) };
  };

  function renderTopList() {
    topBox.replaceChildren();
    topBox.hidden = !top.length;
    if (!top.length) return;
    const list = h("ol", {});
    for (const t of top) {
      const tx = topTexts[t.rank - 1];
      const b = h("button", { attrs: { type: "button", "data-rank": String(t.rank) } },
        h("span", { class: "rk mono", text: String(t.rank), attrs: { "aria-hidden": "true" } }),
        h("span", { class: "m mono" }, ...tx.meta.split(" · ").flatMap((part, k) => [k ? " · " : "", h("span", { text: part })])), // breaks only between parts
        h("span", { class: "w", text: tx.why }));
      b.setAttribute("aria-label", `Mjesto ${t.rank}, ${tx.meta}. ${tx.why}`);
      b.addEventListener("click", () => focusTop(t));
      list.append(h("li", {}, b));
    }
    topBox.append(
      h("h3", { attrs: { id: "h-top" }, text: top.length === 1 ? "Najbolje mjesto" : "Najbolja mjesta" }),
      h("p", { class: "fine", text: v2 ? "Redoslijed: prvo vrlo pogodna područja, pa pogodna uz ograničenja, a unutar njih prosječna ocjena uz mali dodatak za veličinu. Brojevi su isti kao na karti." : "Redoslijed: prosječna ocjena, uz mali dodatak za veličinu područja (privremeno pravilo). Brojevi su isti kao na karti." }),
      list,
    );
  }

  function onMapClick(e: { lngLat: { lng: number; lat: number } }) {
    if (mode === "parcel" && result && !empty) dropPin(e.lngLat.lng, e.lngLat.lat); // "Imam svoju parcelu": the click marks the parcel
    inspect(e.lngLat);
  }

  /** open the card for a map point (a click or a place found by the search) */
  function inspect(ll: { lng: number; lat: number }) {
    if (!result || empty) return;
    const e = { lngLat: ll };
    const cell = lonLatToCell(result, e.lngLat.lng, e.lngLat.lat);
    const raw = cell ? result.scores[cell.row * result.width + cell.col] : NODATA;
    const label = cell ? labels[cell.row * result.width + cell.col] : 0;
    const weather = raw === NODATA || mode !== "parcel" ? undefined : fetchOutlook(e.lngLat.lng, e.lngLat.lat); // only the parcel block reads it
    const own = cell && v2 ? v2.classes[cell.row * result.width + cell.col] : 0;
    // neighbours only where they show, and never inside the chosen municipality (its masked land keeps its own card)
    const mine = feature(slug);
    const nb = v2 && prefs.zones && label === 0 && !(own >= 1 && own <= 4) && !(mine && inGeometry(mine.geometry, ll.lng, ll.lat)) ? neighbourAt(ll) : null;
    if (nb) {
      // a neighbouring municipality's land: its class in words and the way there, for the same crop
      selectedZone = null;
      const band = classBand(nb.cls);
      const content = pointCardV2({ place: name(nb.slug), cropId, text: { title: `${cropLabel}: ${band}`, text: null, lines: [], band }, score: null, cls: nb.cls }, closeCard);
      const go = h("button", { class: "btn", text: `Pogledaj ${whomAcc(nb.slug, name(nb.slug))}`, attrs: { type: "button" } });
      go.onclick = () => deps.onChangeMunicipality(nb.slug);
      content.querySelector(".pp-lim")?.append(go);
      showCard(content);
      void paint(0);
      flyToCard(e.lngLat);
    } else if (label > 0) {
      selectZone(label, e.lngLat, undefined, raw === NODATA ? null : raw);
    } else if (v2) {
      selectedZone = null;
      const f = cellFacts(result, { scores: result.scores, ...v2 }, ll.lng, ll.lat);
      const text = cellText({ cropLabel, score: f?.score ?? null, cls: f?.cls ?? 0, limiting: f?.limiting ?? 0, reason: f?.reason ?? 0, label: f?.label ?? 0, canyon: f?.canyon, excluded: v2.excluded, why: excludedWhy(cropId) }, deps.index.criteria);
      showCard(pointCardV2({ place: name(slug), cropId, text, score: f?.score ?? null, cls: f?.cls ?? 0,
        panel: mode === "parcel" ? { crop: (CROP_CONFIG as unknown as Record<string, CropConfig>)[cropId] ?? {}, spot: { lon: ll.lng, lat: ll.lat },
          onSave: () => { const id = saveParcel(cropId, slug, ll.lng, ll.lat); if (id) deps.onOpenParcel?.(id); return id !== null; } } : undefined }, closeCard));
      void paint(0);
      flyToCard(e.lngLat);
    } else {
      selectedZone = null;
      const frostPct = cell && frostGrid && frostCap ? frostGrid[cell.row * result.width + cell.col] : 0;
      showCard(pointCard({ place: name(slug), cropLabel, score: raw === NODATA ? null : raw,
        publicGreen: cell !== null && publicGrid?.[cell.row * result.width + cell.col] === 1,
        built: cell !== null && builtGrid?.[cell.row * result.width + cell.col] === 1,
        frostCap: frostPct > 0 && frostCap ? { pct: frostPct, max_score: frostCap.max_score, key: frostCap.key } : undefined,
        panel: mode === "parcel" ? { cropId, crop: (CROP_CONFIG as unknown as Record<string, CropConfig>)[cropId] ?? {}, spot: { lon: ll.lng, lat: ll.lat },
          onSave: () => { const id = saveParcel(cropId, slug, ll.lng, ll.lat); if (id) deps.onOpenParcel?.(id); return id !== null; } } : undefined }, closeCard));
      void paint(0);
      flyToCard(e.lngLat);
    }
    // "Moja parcela": alerts, satellite history and "Zapamti", only for the visitor's own parcel on land we score
    if (mode === "parcel" && weather) {
      cardAbort = new AbortController();
      const block = parcelBlock({ cropId, slug, lon: ll.lng, lat: ll.lat, weather, signal: cardAbort.signal, onOpen: deps.onOpenParcel });
      const kz = card.querySelector(".card-in > .kz");
      if (kz) kz.before(block);
      else card.querySelector(".card-in")?.append(block);
    }
  }

  /** keep the clicked place visible next to the card (desktop: the card covers the right part of the map) */
  function flyToCard(at: { lng: number; lat: number }) {
    if (!map || matchMedia("(max-width: 900px)").matches) return;
    map.easeTo({ center: [at.lng, at.lat], padding: { top: 0, bottom: 0, left: 0, right: card.offsetWidth }, duration: 450, essential: false });
  }

  /** the open card's background work ("Moja parcela" satellite reads); stopped whenever the card changes or closes */
  let cardAbort: AbortController | null = null;
  const stopCardWork = () => { cardAbort?.abort(); cardAbort = null; };

  function showCard(content: HTMLElement) {
    stopCardWork();
    const wasOpen = !card.hidden;
    card.replaceChildren(content);
    card.hidden = false;
    card.classList.add("open");
    document.body.classList.add("card-open");
    if (!wasOpen) {
      const phone = matchMedia("(max-width: 900px)").matches;
      const frames: Keyframe[] = prefersReducedMotion()
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [{ opacity: 0, transform: phone ? "translateY(24px)" : "scale(.97)" }, { opacity: 1, transform: "none" }];
      card.animate(frames, { duration: phone ? 220 : 180, easing: EASE_OUT });
    }
    card.querySelector<HTMLElement>(".x")?.focus({ preventScroll: true });
    card.scrollTop = 0;
  }

  function closeCard() {
    closeNoZones(false); // every way back (data-back, crop, municipality) passes here, so the modal never outlives the result
    stopCardWork();
    cancelSpotWeek();
    if (card.hidden) return;
    const done = () => { card.hidden = true; card.classList.remove("open"); card.replaceChildren(); };
    document.body.classList.remove("card-open");
    card.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, easing: EASE_OUT }).finished.then(done, done);
    selectedZone = null;
    markTop(0);
    void paint(0);
    map?.easeTo({ padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: 350, essential: false });
    map?.getCanvas().focus({ preventScroll: true });
  }

  addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !card.hidden && !document.querySelector("#curtain.on")) closeCard();
  });

  // layer switches and zoom buttons
  tools.querySelectorAll<HTMLButtonElement>("[data-layer]").forEach((b) =>
    b.addEventListener("click", () => {
      const key = ({ sat: "sat", zones: "zones", borders: "borders" } as const)[b.dataset.layer as "sat" | "zones" | "borders"];
      prefs[key] = !prefs[key];
      b.setAttribute("aria-pressed", String(prefs[key]));
      applyPrefs();
    }),
  );
  $("#res-zoom").querySelectorAll<HTMLButtonElement>("[data-zoom]").forEach((b) =>
    b.addEventListener("click", () => (b.dataset.zoom === "in" ? map?.zoomIn() : map?.zoomOut())),
  );

  let mode: Mode = "areas";
  let cropId = "";
  let gen = 0; // one number per search, so late timers of an older search do nothing

  async function prepare(cropIn: string, slugIn: string, modeIn: Mode, hooks: PrepareHooks): Promise<boolean> {
    section.hidden = false; // the map needs a visible container to get its size
    const my = ++gen; // a timed-out older search must not overwrite a newer one
    closeCard();
    closeNoZones(false);
    clearNeighbours();
    clearTopMarkers();
    const cap = deps.index.crops.find((c) => c.id === cropIn)?.late_frost_cap ?? null;
    const [data] = await Promise.all([loadMunicipality(deps.source, cropIn, slugIn), ensureMap()]);
    if (hooks.cancelled() || my !== gen) return false;
    const cells = data.width * data.height;
    const isV2 = isV2Result(data);
    // model v2: class and limiting grids (needed for the map), mask reasons (only the point card needs them); v1: frost cap, public, built
    const [grid, green, built, classGrids, mask] = await Promise.all([
      !isV2 && cap ? loadFrostCap(deps.source, cropIn, slugIn).catch(() => null) : Promise.resolve(null),
      isV2 ? Promise.resolve(null) : loadPublicGreen(deps.source, slugIn).catch(() => null),
      isV2 ? Promise.resolve(null) : loadBuilt(deps.source, slugIn).catch(() => null),
      isV2 ? loadClassGrids(deps.source, cropIn, slugIn, cells) : Promise.resolve(null),
      isV2 ? loadMaskV2(deps.source, slugIn, cells).catch(() => null) : Promise.resolve(null),
    ]);
    if (hooks.cancelled() || my !== gen) return false;
    v2 = classGrids ? { ...classGrids, reason: mask?.reason, label: mask?.label, canyon: mask?.canyon, excluded: isExcluded(classGrids.classes, classGrids.limiting) } : null;
    result = data;
    frostCap = cap;
    frostGrid = grid && grid.length === data.width * data.height ? grid : null;
    publicGrid = green && green.length === data.width * data.height ? green : null;
    builtGrid = built && built.length === data.width * data.height ? built : null;
    slug = slugIn;
    mode = modeIn;
    cropLabel = deps.index.crops.find((c) => c.id === cropIn)?.label ?? cropIn;
    cropId = cropIn;
    const zoned = v2 ? labelClassZones(result, v2.classes, result.zone_block_cells ?? 0) : labelZones(result, result.scores, GOOD, result.zone_block_cells ?? 0);
    labels = zoned.labels;
    stats = zoneStats(result, result.scores, labels, zoned.count, v2?.classes);
    if (v2) preferListedClass(stats, result.zones);
    hooks.stage(1);

    const big = stats.filter((s) => s.area_m2 >= MIN_HEADLINE_ZONE_M2);
    empty = mode === "areas" && big.length === 0;
    top = mode === "areas" && !empty ? pickTopZones(result, labels, stats) : [];
    topTexts = topPlaceTexts(top.map(textInput), deps.index.criteria);
    const nearest = result.nearest_with_zones;
    const f = feature(slug);
    target = f ? geometryBounds(f.geometry) : COUNTRY;
    applyState(slug, nearest);
    await paint(0);
    if (hooks.cancelled() || my !== gen) return false;
    describe(cropId, mode, big, nearest);
    renderTopList();
    drawTopMarkers();
    $("#res-bg").style.setProperty("--photo", `url(${empty ? EMPTY_PHOTO : REGION_PHOTO[regionOf(slug)]})`);
    hooks.stage(2);
    if (hooks.cancelled() || my !== gen) return false;

    const m = map!;
    m.resize();
    m.fitBounds(empty ? COUNTRY : target, { padding: 28, animate: false });
    await idle(m, 2500);
    if (my !== gen) return false;
    hooks.stage(3);
    m.jumpTo({ center: [19.3, 42.75], zoom: 6.2 });
    m.fitBounds(COUNTRY, { padding: 28, animate: false });
    await idle(m, 1500);
    if (my !== gen) return false;
    readyGen = my;
    hooks.stage(4);
    return true;
  }
  let readyGen = 0; // the last search that finished preparing; a late reveal timer of an older one must not fly

  /** the flight from the Montenegro overview to the municipality (design/motion.md 7.9) */
  function reveal() {
    const m = map;
    if (!m || readyGen !== gen) return;
    if (empty) openNoZones(); // hides the left panel, so it goes before the resize
    m.resize();
    if (empty) {
      m.fitBounds(COUNTRY, { padding: 28, animate: false });
      return;
    }
    const ms = coarse ? 1000 : 1400;
    m.fitBounds(target, { padding: 40, duration: ms, essential: false, easing: (t) => (t < 0.5 ? 16 * t ** 5 : 1 - (-2 * t + 2) ** 5 / 2) });
    // the numbered places and the neighbours come once the map has landed, so their work never stutters the flight;
    // the timer covers a flight that ends without a moveend
    const run = gen;
    let landed = false;
    const land = () => {
      if (landed || run !== gen) return; // a newer search owns the map now
      landed = true;
      if (top.length) showTopMarkers();
      if (v2) void drawNeighbours(run);
    };
    m.once("moveend", land);
    setTimeout(land, ms + 300);
  }

  /**
   * The no-zone case (owner, 2026-12-07). The left panel says it, with the nearest municipality that has zones. Model v2 also
   * builds the centred window (approved screen v2-nema-zona); reveal() opens it, and closing it brings the left panel back.
   */
  function showNoZones(i: { cropId: string; cropLabel: string; municipality: string; nearestSlug: string | null }) {
    const summary = $("#res-sum");
    const nearestBtn = $("#res-nearest") as HTMLButtonElement;
    const nearestLine = noZonesLine({ cropId: i.cropId, municipality: i.municipality, nearest: i.nearestSlug ? name(i.nearestSlug) : null, nearestKm: result?.nearest_zone_km,
      noneAnywhere: result?.no_zones_anywhere === true, nearestKind: result?.nearest_kind ?? undefined });
    // an excluded crop (approved screen v2-iskljuceno): the excluded line, one sentence on why, then the nearest municipality
    summary.textContent = v2?.excluded ? [`${i.cropLabel}: ${EXCLUDED_LINE}.`, excludedWhy(i.cropId), nearestLine.replace(/^[^.]*\.\s*/, "")].filter(Boolean).join(" ") : nearestLine;
    if (i.nearestSlug) {
      const s = i.nearestSlug;
      nearestBtn.hidden = false;
      nearestBtn.textContent = `Pogledaj opštinu ${name(s)}`;
      nearestBtn.onclick = () => deps.onChangeMunicipality(s);
    }
    if (v2) buildNoZones(i);
  }

  /** neighbouring municipalities (owner, 2026-12-07): their graded land, faint, loaded once the chosen one is on screen */
  // only the 80 m class grid stays for the click test; scores and the zone JSON go once the layer is painted
  let nbs: { slug: string; grid: GridInfo; classes: Uint8Array; url: string }[] = [];
  async function drawNeighbours(run: number) {
    const crop = cropId;
    const t0 = performance.now();
    for (const s of neighbourSlugs(deps.boundaries, slug)) { // one at a time: a single 80 m grid in memory, short main-thread steps
      try {
        const full = await loadMunicipality(deps.source, crop, s);
        if (run !== gen) return;
        if (!isV2Result(full)) continue;
        // 4× coarser (80 m): 16× fewer pixels, plenty at 28 % opacity (review r1-web: Kolašin's 7 neighbours were 26 M cells at 20 m)
        const classes = await loadClasses(deps.source, crop, s, full.width * full.height);
        if (run !== gen) return;
        const t1 = performance.now();
        const g = downsampleClasses(full, classes, full.scores, 4);
        const canvas = document.createElement("canvas");
        canvas.width = g.width;
        canvas.height = g.height;
        canvas.getContext("2d")!.putImageData(new ImageData(classesToRgba(g.classes, g.scores, new Int32Array(0), 0, NEIGHBOUR_ALPHA), g.width, g.height), 0, 0);
        performance.measure(`gs-nb-paint-${s}`, { start: t1 });
        const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok));
        if (run !== gen || !map) return;
        if (!blob) continue;
        const url = URL.createObjectURL(blob);
        const id = `nb-${s}`;
        map.addSource(id, { type: "image", url, coordinates: cornersLonLat(g) });
        map.addLayer({ id, type: "raster", source: id, layout: { visibility: prefs.zones ? "visible" : "none" },
          paint: { "raster-resampling": "nearest", "raster-fade-duration": 0 } }, map.getLayer("scores") ? "scores" : "muni-line"); // under the chosen one
        nbs.push({ slug: s, grid: { x0: g.x0, y1: g.y1, cell_m: g.cell_m, width: g.width, height: g.height }, classes: g.classes, url });
      } catch { /* a neighbour that does not load stays blank; the chosen municipality is not affected */ }
    }
    performance.measure("gs-neighbours", { start: t0 }); // DevTools Performance panel: all neighbours, load to layer
  }
  function clearNeighbours() {
    for (const n of nbs) {
      const id = `nb-${n.slug}`;
      if (map?.getLayer(id)) map.removeLayer(id);
      if (map?.getSource(id)) map.removeSource(id);
      URL.revokeObjectURL(n.url);
    }
    nbs = [];
  }
  /** the classed neighbour cell under a point (class 1-4), or null */
  function neighbourAt(ll: { lng: number; lat: number }) {
    for (const n of nbs) {
      const c = lonLatToCell(n.grid, ll.lng, ll.lat);
      const cls = c ? n.classes[c.row * n.grid.width + c.col] : 0;
      if (cls >= 1 && cls <= 4) return { slug: n.slug, cls };
    }
    return null;
  }

  // the no-zone window: built behind the clouds, opened by reveal()
  let nz: HTMLElement | null = null;
  function buildNoZones(i: { cropId: string; cropLabel: string; nearestSlug: string | null }) {
    const s = i.nearestSlug;
    const limit = limitingLine(deps.index.criteria, mainLimiting(v2!.classes, v2!.limiting));
    const why = v2!.excluded
      ? [h("p", { text: `${i.cropLabel}: ${EXCLUDED_LINE}.` }), ...(excludedWhy(i.cropId) ? [h("p", { text: excludedWhy(i.cropId)! })] : [])]
      : limit ? [h("p", { text: limit })] : [];
    const km = result?.nearest_zone_km;
    const near = s
      ? [h("p", { class: "nz-l", text: "Najbliža opština sa zonama" }),
        h("p", { class: "nz-near", text: km == null ? name(s) : `${name(s)}, ${nearKm(km)}` }, ...(km == null ? [] : [h("small", { text: "vazdušnom linijom" })]))]
      : [h("p", { text: result?.no_zones_anywhere ? "Nijedna opština nema zona za ovu kulturu." : "Najbližu opštinu sa zonama nismo uspjeli odrediti." })];
    const pick = s ? h("button", { class: "btn", text: `Izaberi ${whomAcc(s, name(s))}`, attrs: { type: "button" } }) : null;
    if (pick) pick.onclick = () => deps.onChangeMunicipality(s!);
    const back = h("button", { class: "nz-link", text: "Promijeni opštinu", attrs: { type: "button" } });
    back.onclick = () => ($('#res-info [data-back="opstina"]') as HTMLAnchorElement).click(); // the panel's own link: same route back
    const place = whereIn(slug, name(slug));
    nz = h("div", { class: "nz", attrs: { hidden: "" } },
      h("div", { class: "nz-w", attrs: { role: "dialog", "aria-modal": "true", "aria-labelledby": "nz-h", "aria-describedby": "nz-d" } },
        h("h3", { attrs: { id: "nz-h" }, text: `${place.charAt(0).toUpperCase()}${place.slice(1)} nema zona za ${cropAfterZa(i.cropId)}.` }),
        h("div", { attrs: { id: "nz-d" } }, ...why),
        ...near,
        h("div", { class: "nz-act" }, ...(pick ? [pick] : []), back),
        kakoZnamo("agri-v2", kakoCrop(i.cropId))));
    nz.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { e.stopPropagation(); closeNoZones(true); return; }
      if (e.key !== "Tab") return;
      const f = [...nz!.querySelectorAll<HTMLElement>("button, a[href]")].filter((x) => x.offsetParent !== null && !x.closest("[inert]")); // the closed "Kako znamo" sheet is inert, not hidden
      const [first, last] = [f[0], f[f.length - 1]];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
    $("#res-map-box").append(nz);
  }

  /** enter: scrim fades, window from 0.97 at the centre, 200 ms ease-out; reduced motion keeps the fade only */
  function openNoZones() {
    if (!nz || !nz.hidden) return;
    nz.hidden = false;
    section.classList.add("nz-open");
    const w = nz.firstElementChild as HTMLElement;
    nz.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: EASE_OUT });
    w.animate(prefersReducedMotion() ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: "scale(0.97)" }, { opacity: 1, transform: "scale(1)" }], { duration: 200, easing: EASE_OUT });
    (w.querySelector<HTMLElement>(".btn") ?? w.querySelector<HTMLElement>(".nz-link"))?.focus({ preventScroll: true });
  }

  /** exit is quicker (140 ms); the left panel with the same message comes back and takes the focus */
  function closeNoZones(animate: boolean) {
    const el = nz;
    if (!el) return;
    nz = null;
    const done = () => {
      el.remove();
      if (nz !== null) return; // a newer search built its own window during the exit: its class and focus stay
      section.classList.remove("nz-open");
      map?.resize();
      if (animate) $("#h-rezultat").focus({ preventScroll: true });
    };
    if (!animate || el.hidden) { done(); return; }
    el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, easing: EASE_OUT, fill: "forwards" }).finished.then(done, done);
  }

  /** the place name in the verdict: a late answer of the previous municipality must not paint over the new one */
  let verdictAbort: AbortController | null = null;

  function describe(cropId: string, mode: Mode, big: ZoneStats[], nearestSlug: string | null) {
    findSeq++; // a late reply from the previous municipality must not fill the list
    verdictAbort?.abort();
    const municipality = name(slug);
    const crop = deps.index.crops.find((c) => c.id === cropId)!;
    // "Najbolje" in the summary is place 1 of the list, so the headline and the numbers on the map agree
    const best = top[0]?.stat ?? big.reduce<ZoneStats | null>((a, s) => (!a || s.meanScore * s.area_m2 > a.meanScore * a.area_m2 ? s : a), null);
    const heading = $("#h-rezultat");
    heading.replaceChildren(`${crop.label}, `, h("span", { class: "bl", text: municipality }));
    const summary = $("#res-sum");
    const nearestBtn = $("#res-nearest") as HTMLButtonElement;
    const help = $("#res-help");
    help.replaceChildren();
    nearestBtn.hidden = true;
    nearestBtn.onclick = null;
    section.classList.toggle("is-empty", empty);
    section.classList.toggle("is-parcel", mode === "parcel");

    if (mode === "parcel") {
      summary.textContent = `Označite svoju parcelu: nađite selo ispod ili kliknite na mapu tačno gdje je. Ocjena za ${cropAfterZa(cropId)} (0 do 100) i razlozi otvaraju se odmah.`;
    } else if (best && v2) {
      summary.textContent = classAreaLine(result!.summary); // approved screen v2-legenda: the class areas in words
    } else if (best) {
      const verdict = (place?: string | null) => panelVerdict({ cropLabel: crop.label, sharePct: suitableShare(result!.scores, GOOD), bestRank: 1, place });
      summary.textContent = verdict();
      const ctl = (verdictAbort = new AbortController());
      const [lon, lat] = top[0]?.anchor ?? best.centroid;
      void nearestPlaceName(lon, lat, { signal: ctl.signal }).then((p) => { if (!ctl.signal.aborted) summary.textContent = verdict(p); });
    } else {
      showNoZones({ cropId, cropLabel: crop.label, municipality, nearestSlug });
    }

    const centre = deps.advisory.municipalities[slug]?.centre;
    help.append(
      h("p", {}, centre ? `Najbliži regionalni centar savjetodavne službe: ${centre}. ` : "",
        h("a", { text: "Aktuelni kontakti za poljoprivredne proizvođače", attrs: { href: deps.advisory.contact_url, target: "_blank", rel: "noopener" } })),
      // official e-cadastre of Uprava za nekretnine (katastar.me is not theirs; checked 2026-11-11)
      h("p", {}, "Podatke o parceli provjerite u ", h("a", { text: "eKatastru Uprave za nekretnine", attrs: { href: "https://www.ekatastar.me/ekatastar-web/", target: "_blank", rel: "noopener" } }), "."),
    );
    // best-areas mode with a place 1: the advice panel (its own "Kako znamo" sits under the save button)
    const advBox = $("#res-advice");
    const advFoot = $("#res-advice-foot");
    advBox.replaceChildren();
    advFoot.replaceChildren();
    cancelAdvice();
    const first = mode === "areas" && !empty ? top[0] : undefined;
    advBox.hidden = advFoot.hidden = !first;
    if (first) {
      const crop0 = (CROP_CONFIG as unknown as Record<string, CropConfig>)[cropId] ?? {};
      const panel = advicePanel({
        cropId,
        v2: v2 !== null,
        doLines: doLines({ bestRank: 1, bestAreaM2: first.stat.area_m2, bestScore: first.stat.meanScore, zone: matchListedZone(first.stat, result!.zones), crop: crop0 }),
        limit: limitLine(matchListedZone(first.stat, result!.zones), crop0, deps.index.criteria),
        spot: { lon: first.anchor[0], lat: first.anchor[1] },
        parcels: { slug, zone: zonePolygon(result!, labels, first.stat.label) },
        onSave: () => { const id = saveParcel(cropId, slug, first.anchor[0], first.anchor[1]); if (id) deps.onOpenParcel?.(id); return id !== null; },
      });
      advBox.append(...panel.body);
      advFoot.append(...panel.foot, panel.credit);
    }
    const wx = $("#res-wx");
    wx.replaceChildren();
    if (!empty) {
      const [w, so, e, n] = target;
      wx.append(weatherBlock(fetchOutlook((w + e) / 2, (so + n) / 2), !first), ...(first ? [] : [v2 ? kakoZnamo("agri-v2", kakoCrop(cropId)) : kakoZnamo("agri-popup")]));
    }
    find.hidden = mode !== "parcel";
    findList.replaceChildren();
    findInput.value = "";
    pin?.remove();
    pin = null;
    legend.hidden = empty;
    setLegendBody(v2 ? cropId : null);
    tools.hidden = empty;
    mapTag.hidden = mode !== "parcel" || empty;
    mapTag.textContent = "KLIKNITE GDJE JE VAŠA PARCELA";
    $("#res-zoom").hidden = empty;
  }

  // "Imam svoju parcelu": search a place or village (Photon, OpenStreetMap) and jump to it
  const find = $("#res-find") as HTMLFormElement;
  const findInput = find.querySelector("input")!;
  const findList = $("#res-find-list");
  let pin: Marker | null = null;
  const searchBox = (): [number, number, number, number] => [target[0] - 0.05, target[1] - 0.05, target[2] + 0.05, target[3] + 0.05];
  /** the visitor's own parcel: one cantaloupe pin, moved by every new click or search */
  function dropPin(lon: number, lat: number) {
    pin?.remove();
    pin = new Marker({ color: "#FC734D" }).setLngLat([lon, lat]).addTo(map!);
    mapTag.hidden = true; // the hint has done its job
  }
  function goToPlace(p: Place) {
    findList.replaceChildren();
    dropPin(p.lon, p.lat);
    map!.flyTo({ center: [p.lon, p.lat], zoom: parcelStartZoom() + 1, duration: 1100, essential: false });
    inspect({ lng: p.lon, lat: p.lat });
  }
  let findSeq = 0; // only the newest parcel search may fill the list
  find.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const mySeq = ++findSeq;
    findList.replaceChildren(h("li", { class: "fine", text: "Tražimo..." }));
    const places = await searchPlaces(findInput.value, searchBox());
    if (mySeq !== findSeq) return;
    if (places === null) {
      findList.replaceChildren(h("li", { class: "fine", text: "Pretraga mjesta trenutno nije dostupna. Kliknite na mapu gdje je parcela." }));
    } else if (!places.length) {
      findList.replaceChildren(h("li", { class: "fine", text: "Nema rezultata u ovoj opštini. Probajte drugi naziv ili kliknite na mapu." }));
    } else {
      findList.replaceChildren(...places.map((p) => {
        const b = h("button", { attrs: { type: "button" } }, h("b", { text: p.name }), p.detail ? h("span", { text: ` ${p.detail}` }) : "");
        b.addEventListener("click", () => goToPlace(p));
        return h("li", {}, b);
      }), h("li", { class: "fine mono", text: "MJESTA · OpenStreetMap preko Photon-a" }));
    }
  });

  function getContext(): GeoContext | undefined {
    if (!result) return undefined;
    const ctx: GeoContext = { crop: cropLabel, municipality: name(slug) };
    const zone = selectedZone?.zone;
    if (selectedZone) ctx.score = Math.round(selectedZone.stat.meanScore);
    if (zone && v2) ctx.factors = ratingRows(zone.rating_means ?? {}, deps.index.criteria).map((r) => ({ name: r.label, value: `${Math.round(r.value * 100)} od 100` }));
    else if (zone) ctx.factors = factorRows(zone.factor_means ?? {}).map((r) => ({ name: r.label, value: `${Math.round(r.value * 100)}% ${r.level}` }));
    return ctx;
  }

  /** place 1 (or, in parcel mode, the biggest zone) opens its card (used by the ?korak=popup hook and handy as a keyboard route into the map) */
  function openBestZone() {
    if (top[0]) { focusTop(top[0]); return; }
    const best = stats.filter((s) => s.area_m2 >= MIN_HEADLINE_ZONE_M2).sort((a, b) => b.area_m2 * b.meanScore - a.area_m2 * a.meanScore)[0];
    if (best) selectZone(best.label);
  }

  /** a remembered parcel (localStorage): pin, flight and card, as if the visitor had found it again */
  const openParcel = (lon: number, lat: number) => {
    if (!result || empty) { // the opština has no scores for this crop any more: say so instead of an empty map
      const close = h("button", { class: "x", text: "Zatvori", attrs: { type: "button" } });
      close.addEventListener("click", closeCard);
      showCard(h("div", { class: "card-in" }, h("div", { class: "card-head" }, h("span"), close), staleParcelBlock(SAVED_EMPTY)));
      return;
    }
    goToPlace({ name: "", detail: "", lon, lat });
    if (!card.querySelector(".pc")) card.querySelector(".card-in")?.append(staleParcelBlock());
  };

  /** the card of one map point, as a click there would open it (used by the ?tacka= screenshot hook) */
  const inspectAt = (lon: number, lat: number) => { inspect({ lng: lon, lat }); };

  return { prepare, reveal, getContext, closeCard, openBestZone, openParcel, inspectAt, isEmpty: () => empty, get map() { return map; } };
}
