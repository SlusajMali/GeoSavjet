import { Map as MapLibreMap, type GeoJSONSourceSpecification } from "maplibre-gl";
import type { Boundaries } from "../data/extras";
import { MAP_TEXT } from "../map/basemap";
import { geometryBounds } from "../analysis/bounds";
import { h } from "./dom";

export const MONTENEGRO_BOUNDS: [number, number, number, number] = [18.4, 41.8, 20.4, 43.6];

export interface PickerHooks {
  onPick: (slug: string) => void;
  /** slug while the pointer or keyboard focus is on a municipality (map or list), null when it leaves */
  onHover: (slug: string | null) => void;
}

/** Montenegro with 25 clickable municipalities, next to the same 25 as a plain list. Own layers only, no basemap tiles. */
export function initMunicipalityPicker(boundaries: Boundaries, list: HTMLElement, mapEl: HTMLElement, hooks: PickerHooks) {
  const buttons = new Map<string, HTMLButtonElement>();
  let selected: string | null = null;
  let hovered: string | null = null;
  let map: MapLibreMap | null = null;

  const hover = (slug: string | null) => {
    if (slug === hovered) return;
    if (map?.getSource("muni") && hovered) map.setFeatureState({ source: "muni", id: hovered }, { hover: false });
    hovered = slug;
    if (map?.getSource("muni") && slug) map.setFeatureState({ source: "muni", id: slug }, { hover: true });
    if (map) map.getCanvas().style.cursor = slug ? "pointer" : "";
    hooks.onHover(slug);
  };

  // While the page scrolls under a resting pointer (html.is-scrolling, site/shell.ts) buttons and map shapes slide past it. Each pass would
  // repaint the map and the region photo, so pointer hover waits until the scroll rests, then the last one applies. Keyboard focus is direct.
  let later = 0;
  const pointerHover = (slug: string | null) => {
    clearTimeout(later);
    if (document.documentElement.classList.contains("is-scrolling")) later = window.setTimeout(() => pointerHover(slug), 160);
    else hover(slug);
  };

  function mark(slug: string) {
    if (map?.getSource("muni")) {
      if (selected && selected !== slug) map.setFeatureState({ source: "muni", id: selected }, { selected: false });
      map.setFeatureState({ source: "muni", id: slug }, { selected: true });
      map.setFilter("muni-sel", ["==", ["get", "slug"], slug]);
    }
    selected = slug;
    buttons.forEach((b, s) => b.setAttribute("aria-pressed", String(s === slug)));
  }

  const choose = (slug: string) => {
    mark(slug);
    hooks.onPick(slug);
  };

  for (const f of [...boundaries.features].sort((a, b) => a.properties.name.localeCompare(b.properties.name, "bs"))) {
    const slug = f.properties.slug;
    const button = h("button", { text: f.properties.name, attrs: { type: "button", "aria-pressed": "false", "data-slug": slug } });
    button.addEventListener("click", () => choose(slug));
    button.addEventListener("pointerenter", () => pointerHover(slug));
    button.addEventListener("pointerleave", () => pointerHover(null));
    button.addEventListener("focus", () => hover(slug));
    button.addEventListener("blur", () => hover(null));
    buttons.set(slug, button);
    list.append(h("li", {}, button));
  }

  /** Create the map once its section is visible (a hidden container has size 0). */
  function mount() {
    if (map) {
      map.resize();
      map.fitBounds(MONTENEGRO_BOUNDS, { padding: 12, animate: false });
      return;
    }
    map = new MapLibreMap({
      container: mapEl,
      style: { version: 8, sources: {}, layers: [] },
      bounds: MONTENEGRO_BOUNDS,
      fitBoundsOptions: { padding: 12 },
      locale: MAP_TEXT,
      dragRotate: false,
      attributionControl: false,
    });
    const m = map;
    m.on("error", (e) => console.warn("[karta opština]", e.error?.message ?? e));
    // the whole country stays in view: no zoom, no pan
    m.scrollZoom.disable();
    m.dragPan.disable();
    m.touchZoomRotate.disable();
    m.doubleClickZoom.disable();
    m.keyboard.disable();
    // the map answers only to the pointer; the list is the keyboard path, so the canvas is no empty tab stop
    m.getCanvas().tabIndex = -1;
    new ResizeObserver(() => { m.resize(); m.fitBounds(MONTENEGRO_BOUNDS, { padding: 12, animate: false }); }).observe(mapEl);
    m.on("load", () => {
      m.addSource("muni", { type: "geojson", data: boundaries as unknown as GeoJSONSourceSpecification["data"], promoteId: "slug" });
      m.addLayer({ id: "muni-fill", type: "fill", source: "muni", paint: { "fill-color": "#0B1822", "fill-opacity": 0.94 } });
      m.addLayer({
        id: "muni-hi", type: "fill", source: "muni",
        paint: {
          "fill-color": "#0297DE",
          "fill-opacity": ["case", ["boolean", ["feature-state", "selected"], false], 0.38, ["boolean", ["feature-state", "hover"], false], 0.24, 0],
          "fill-opacity-transition": { duration: 150, delay: 0 },
        },
      });
      m.addLayer({ id: "muni-line", type: "line", source: "muni", paint: { "line-color": "#0297DE", "line-opacity": 0.75, "line-width": 1 } });
      m.addLayer({ id: "muni-sel", type: "line", source: "muni", filter: ["==", ["get", "slug"], ""], paint: { "line-color": "#FC734D", "line-width": 2.2 } });
      m.on("click", "muni-fill", (e) => {
        const slug = e.features?.[0]?.properties?.slug as string | undefined;
        if (slug) choose(slug);
      });
      m.on("mousemove", "muni-fill", (e) => {
        const slug = e.features?.[0]?.properties?.slug as string | undefined;
        pointerHover(slug ?? null);
      });
      m.on("mouseleave", "muni-fill", () => pointerHover(null));
      if (selected) mark(selected);
    });
  }

  return {
    mount,
    /** mark a municipality without firing onPick (used for ?opstina= and for the "nearest" jump) */
    select: mark,
    name: (slug: string) => boundaries.features.find((f) => f.properties.slug === slug)?.properties.name ?? slug,
    bounds: (slug: string) => {
      const f = boundaries.features.find((x) => x.properties.slug === slug);
      return f ? geometryBounds(f.geometry) : MONTENEGRO_BOUNDS;
    },
  };
}
