import { Map as MapLibreMap, Popup, type GeoJSONSourceSpecification, type ImageSource } from "maplibre-gl";
import { geometryBounds } from "../analysis/bounds";
import { cornersLonLat, labelZones, lonLatToCell, NODATA } from "../analysis/grid";
import { matchListedZone, zoneStats, type ZoneStats } from "../analysis/zones";
import type { Advisory, Boundaries } from "../data/extras";
import { loadMunicipality, type MunicipalityResult, type Source, type SuitabilityIndex } from "../data/suitability";
import { noZonesLine, summaryLine } from "../explain/templates";
import { basemapStyle, MAP_TEXT } from "../map/basemap";
import { scoresToRgba } from "../map/overlay";
import { $, h } from "./dom";
import { pointPopup, zonePopup } from "./popup";

const GOOD = 60; // same threshold the Python build uses for zones
/** Zones smaller than this are not counted in the headline (they stay visible on the map). Provisional. */
const MIN_HEADLINE_ZONE_M2 = 10_000;

export type Mode = "areas" | "parcel";
export type Progress = (fraction: number, label: string) => void;

interface Deps {
  source: Source;
  index: SuitabilityIndex;
  boundaries: Boundaries;
  advisory: Advisory;
  onChangeMunicipality: (slug: string) => void;
}

export function createResultView(deps: Deps) {
  let map: MapLibreMap | null = null;
  let popup: Popup | null = null;
  let imageUrl: string | null = null;
  let loaded: Promise<void> | null = null;

  let result: MunicipalityResult;
  let labels: Int32Array;
  let stats: ZoneStats[];
  let cropLabel = "";

  const name = (slug: string) => deps.boundaries.features.find((f) => f.properties.slug === slug)?.properties.name ?? slug;

  function ensureMap(): Promise<void> {
    if (loaded) return loaded;
    map = new MapLibreMap({
      container: "result-map",
      style: basemapStyle(),
      bounds: [18.4, 41.8, 20.4, 43.6],
      cooperativeGestures: true,
      locale: MAP_TEXT,
      dragRotate: false,
      maxPitch: 0,
      attributionControl: { compact: true, customAttribution: "Granice: geoBoundaries (ODbL)" },
    });
    map.on("click", onMapClick);
    // "style.load", not "load": "load" also waits for every basemap tile, so a slow connection would hold the search.
    loaded = new Promise((resolve) => map!.once("style.load", () => {
      map!.addSource("muni", { type: "geojson", data: deps.boundaries as unknown as GeoJSONSourceSpecification["data"] });
      map!.addLayer({ id: "muni-dim", type: "fill", source: "muni", paint: { "fill-color": "#040a12", "fill-opacity": 0.6 } }, "places");
      map!.addLayer({ id: "muni-line", type: "line", source: "muni", paint: { "line-color": "#9bcbff", "line-width": 1.6 } }, "places");
      resolve();
    }));
    return loaded;
  }

  async function paint(selected: number): Promise<void> {
    const canvas = document.createElement("canvas");
    canvas.width = result.width;
    canvas.height = result.height;
    canvas.getContext("2d")!.putImageData(new ImageData(scoresToRgba(result.scores, labels, selected), result.width, result.height), 0, 0);
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok));
    if (!blob) return;
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    imageUrl = URL.createObjectURL(blob);
    const coordinates = cornersLonLat(result);
    const m = map!;
    const existing = m.getSource("scores") as ImageSource | undefined;
    if (existing) {
      existing.updateImage({ url: imageUrl, coordinates });
    } else {
      m.addSource("scores", { type: "image", url: imageUrl, coordinates });
      m.addLayer({ id: "scores", type: "raster", source: "scores", paint: { "raster-resampling": "nearest", "raster-fade-duration": 0 } }, "muni-line");
    }
  }

  function onMapClick(e: { lngLat: { lng: number; lat: number } }) {
    if (!result) return;
    const cell = lonLatToCell(result, e.lngLat.lng, e.lngLat.lat);
    const raw = cell ? result.scores[cell.row * result.width + cell.col] : NODATA;
    const label = cell ? labels[cell.row * result.width + cell.col] : 0;
    popup?.remove();
    let content: HTMLElement;
    if (label > 0) {
      const stat = stats[label - 1];
      content = zonePopup({ cropLabel, areaM2: stat.area_m2, meanScore: stat.meanScore, zone: matchListedZone(stat, result.zones) });
    } else {
      content = pointPopup(cropLabel, raw === NODATA ? null : raw);
    }
    void paint(label);
    popup = new Popup({ maxWidth: "340px" }).setLngLat(e.lngLat).setDOMContent(content).addTo(map!);
    popup.on("close", () => void paint(0));
  }

  async function show(cropId: string, slug: string, mode: Mode, progress: Progress): Promise<void> {
    progress(0.1, "Učitavamo podatke");
    $("#result").hidden = false; // the map needs a visible container to get its size
    const [data] = await Promise.all([loadMunicipality(deps.source, cropId, slug), ensureMap()]);
    result = data;
    cropLabel = deps.index.crops.find((c) => c.id === cropId)?.label ?? cropId;

    progress(0.55, "Povezujemo područja");
    const zoned = labelZones(result, result.scores, GOOD);
    labels = zoned.labels;
    stats = zoneStats(result, result.scores, labels, zoned.count);

    progress(0.8, "Crtamo mapu");
    popup?.remove();
    await paint(0);
    const m = map!;
    m.setFilter("muni-dim", ["!=", ["get", "slug"], slug]);
    m.setFilter("muni-line", ["==", ["get", "slug"], slug]);
    const feature = deps.boundaries.features.find((f) => f.properties.slug === slug);
    $("#result").hidden = false;
    m.resize();
    if (feature) m.fitBounds(geometryBounds(feature.geometry), { padding: 24, animate: false });

    describe(cropId, slug, mode);
    progress(1, "Spremno");
  }

  function describe(cropId: string, slug: string, mode: Mode) {
    const municipality = name(slug);
    const crop = deps.index.crops.find((c) => c.id === cropId)!;
    const big = stats.filter((s) => s.area_m2 >= MIN_HEADLINE_ZONE_M2);
    const best = big.reduce<ZoneStats | null>((a, s) => (!a || s.meanScore * s.area_m2 > a.meanScore * a.area_m2 ? s : a), null);
    const summary = $("#result-summary");
    const help = $("#result-help");
    help.replaceChildren();

    if (mode === "parcel") {
      summary.textContent = `Kliknite na mapi gdje je vaša parcela i vidite ocjenu za ${crop.label.toLowerCase()} (0 do 100).`;
    } else if (best) {
      summary.textContent = summaryLine({ cropId, municipality, count: big.length, bestAreaM2: best.area_m2, bestScore: best.meanScore });
    } else {
      const nearestSlug = result.nearest_with_zones;
      summary.textContent = noZonesLine({ cropId, municipality, nearest: nearestSlug ? name(nearestSlug) : null });
      if (nearestSlug) {
        const go = h("button", { class: "back", text: `Pogledaj opštinu ${name(nearestSlug)}`, attrs: { type: "button" } });
        go.style.cssText = "background:none;border:0;font:inherit;cursor:pointer;text-decoration:underline;padding:0";
        go.addEventListener("click", () => deps.onChangeMunicipality(nearestSlug));
        help.append(h("p", {}, go));
      }
    }

    $("#result-status").textContent = `Procjena iz satelitskih i terenskih podataka. ${capitalise(deps.index.status)}.`;
    const centre = deps.advisory.municipalities[slug]?.centre;
    help.append(
      h("p", {}, centre
        ? `Najbliži regionalni centar savjetodavne službe: ${centre} (vazdušna udaljenost). `
        : "", h("a", { text: "Aktuelni kontakti za poljoprivredne proizvođače", attrs: { href: deps.advisory.contact_url, target: "_blank", rel: "noopener" } })),
      h("p", {}, "Podatke o parceli provjerite u ", h("a", { text: "katastru", attrs: { href: "https://www.katastar.me", target: "_blank", rel: "noopener" } }), "."),
    );
  }

  return { show };
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
