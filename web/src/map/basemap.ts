import type { StyleSpecification } from "maplibre-gl";

const WATER = "#0b3a6b";
const BG = "#06121f";

/** Words shown by MapLibre's "use two fingers / ctrl + scroll" hint, so the page can still scroll. */
export const MAP_TEXT = {
  "CooperativeGesturesHandler.WindowsHelpText": "Za zumiranje mape koristite Ctrl + skrol",
  "CooperativeGesturesHandler.MacHelpText": "Za zumiranje mape koristite ⌘ + skrol",
  "CooperativeGesturesHandler.MobileHelpText": "Mapu pomjerajte sa dva prsta",
};

/** Calm dark basemap (blue water, green land, black ground) on the free OpenFreeMap vector tiles. No API key. */
export function basemapStyle(): StyleSpecification {
  return {
    version: 8,
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    sources: { omt: { type: "vector", url: "https://tiles.openfreemap.org/planet" } },
    layers: [
      { id: "bg", type: "background", paint: { "background-color": BG } },
      { id: "wood", type: "fill", source: "omt", "source-layer": "landcover", filter: ["==", ["get", "class"], "wood"], paint: { "fill-color": "#0b2a22", "fill-opacity": 0.9 } },
      { id: "grass", type: "fill", source: "omt", "source-layer": "landcover", filter: ["in", ["get", "class"], ["literal", ["grass", "farmland"]]], paint: { "fill-color": "#0c2d27", "fill-opacity": 0.6 } },
      { id: "water", type: "fill", source: "omt", "source-layer": "water", paint: { "fill-color": WATER } },
      { id: "waterway", type: "line", source: "omt", "source-layer": "waterway", paint: { "line-color": WATER, "line-width": 1 } },
      {
        id: "roads", type: "line", source: "omt", "source-layer": "transportation", minzoom: 8,
        filter: ["in", ["get", "class"], ["literal", ["motorway", "trunk", "primary", "secondary"]]],
        paint: { "line-color": "#245b94", "line-width": ["interpolate", ["linear"], ["zoom"], 8, 0.6, 14, 2.4] },
      },
      {
        id: "border", type: "line", source: "omt", "source-layer": "boundary", filter: ["==", ["get", "admin_level"], 2],
        paint: { "line-color": "#5aa2ea", "line-width": 1.2, "line-dasharray": [3, 2] },
      },
      {
        id: "places", type: "symbol", source: "omt", "source-layer": "place",
        filter: ["in", ["get", "class"], ["literal", ["city", "town", "village"]]],
        layout: {
          "text-field": ["coalesce", ["get", "name:latin"], ["get", "name"]],
          "text-font": ["Noto Sans Regular"],
          "text-size": ["interpolate", ["linear"], ["zoom"], 7, 11, 13, 15],
        },
        paint: { "text-color": "#d4e6f7", "text-halo-color": BG, "text-halo-width": 1.4 },
      },
    ],
  };
}
