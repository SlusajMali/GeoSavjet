import { Map as MapLibreMap, type GeoJSONSourceSpecification } from "maplibre-gl";
import type { Boundaries } from "../data/extras";
import { MAP_TEXT } from "../map/basemap";
import { $, h } from "./dom";

const STATE_COLOR = ["case",
  ["boolean", ["feature-state", "selected"], false], "#3fbf88",
  ["boolean", ["feature-state", "hover"], false], "#2a74c9",
  "#0d2f52",
];

/** Montenegro with 23 clickable municipalities, next to the same 23 as a plain list. */
export function initMunicipalityPicker(boundaries: Boundaries, onPick: (slug: string) => void) {
  const list = $("#muni-list");
  const buttons = new Map<string, HTMLButtonElement>();
  let selected: string | null = null;
  let hovered: string | null = null;

  const map = new MapLibreMap({
    container: "muni-map",
    style: { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "#06121f" } }] },
    bounds: [18.4, 41.8, 20.4, 43.6],
    fitBoundsOptions: { padding: 16 },
    cooperativeGestures: true,
    locale: MAP_TEXT,
    dragRotate: false,
    attributionControl: { compact: true, customAttribution: "Granice: geoBoundaries (ODbL)" },
  });

  map.on("load", () => {
    map.addSource("muni", { type: "geojson", data: boundaries as unknown as GeoJSONSourceSpecification["data"], promoteId: "slug" });
    map.addLayer({ id: "muni-fill", type: "fill", source: "muni", paint: { "fill-color": STATE_COLOR as never, "fill-opacity": 0.95 } });
    map.addLayer({ id: "muni-line", type: "line", source: "muni", paint: { "line-color": "#5aa2ea", "line-width": 1 } });
    map.on("click", "muni-fill", (e) => {
      const slug = e.features?.[0]?.properties?.slug as string | undefined;
      if (slug) choose(slug);
    });
    map.on("mousemove", "muni-fill", (e) => {
      const slug = e.features?.[0]?.properties?.slug as string | undefined;
      if (!slug || slug === hovered) return;
      if (hovered) map.setFeatureState({ source: "muni", id: hovered }, { hover: false });
      hovered = slug;
      map.setFeatureState({ source: "muni", id: slug }, { hover: true });
      map.getCanvas().style.cursor = "pointer";
    });
    map.on("mouseleave", "muni-fill", () => {
      if (hovered) map.setFeatureState({ source: "muni", id: hovered }, { hover: false });
      hovered = null;
      map.getCanvas().style.cursor = "";
    });
    if (selected) mark(selected);
  });

  function mark(slug: string) {
    if (selected && selected !== slug && map.isStyleLoaded()) map.setFeatureState({ source: "muni", id: selected }, { selected: false });
    selected = slug;
    if (map.getSource("muni")) map.setFeatureState({ source: "muni", id: slug }, { selected: true });
    buttons.forEach((b, s) => b.setAttribute("aria-pressed", String(s === slug)));
  }

  function choose(slug: string) {
    mark(slug);
    onPick(slug);
  }

  for (const f of [...boundaries.features].sort((a, b) => a.properties.name.localeCompare(b.properties.name, "bs"))) {
    const button = h("button", { text: f.properties.name, attrs: { type: "button", "aria-pressed": "false" } });
    button.addEventListener("click", () => choose(f.properties.slug));
    buttons.set(f.properties.slug, button);
    list.append(h("li", {}, button));
  }

  // The map is created while its section is hidden (size 0), so fit the country once the section shows.
  return {
    refit: () => {
      map.resize();
      map.fitBounds([18.4, 41.8, 20.4, 43.6], { padding: 16, animate: false });
    },
  };
}
