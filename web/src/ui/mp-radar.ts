// Moja parcela step 2 radar: RainViewer frames over the satellite basemap, paused on the newest frame until "Pusti".
// The map and the poller start only when the panel nears the viewport; destroy() removes both (one WebGL context).
import type { Map as MapLibreMap } from "maplibre-gl";
import { basemapStyle, MAP_TEXT } from "../map/basemap";
import { fetchRadarFrames, radarPoller, radarTileUrl, RADAR_CREDIT, RADAR_MAX_ZOOM, type RadarFrames } from "../map/radar";
import { h } from "./dom";

const hhmm = (t: number) => new Date(t * 1000).toLocaleTimeString("en-GB", { timeZone: "Europe/Podgorica", hour: "2-digit", minute: "2-digit", hour12: false });

/** Local Podgorica window of the frames; the label's "sada" is the newest frame. */
export function frameClock(f: RadarFrames): { from: string; to: string; label: string } {
  const from = hhmm(f.frames[0].time), to = hhmm(f.frames[f.frames.length - 1].time);
  return { from, to, label: `${from} do ${to} · sada ${to}` };
}

const STEP_MS = 500;
const OPACITY = 0.7;
const CREDIT_HTML = `<a href="${RADAR_CREDIT.href}" target="_blank" rel="noopener">${RADAR_CREDIT.text}</a>`;

export function mountRadar(box: HTMLElement, at: { lon: number; lat: number }): { destroy(): void } {
  const mapEl = h("div", { class: "mp-map-box" });
  const play = h("button", { class: "mp-radar-play", attrs: { type: "button", "aria-pressed": "false" }, text: "Pusti" });
  const segs = h("span", { class: "mp-radar-segs", attrs: { "aria-hidden": "true" } });
  const clock = h("span", { class: "mp-radar-clock" });
  const bar = h("div", { class: "mp-radar-bar", attrs: { hidden: "" } }, play, segs, clock);
  const down = h("p", { class: "mp-radar-down", attrs: { hidden: "" }, text: "Radar trenutno nije dostupan." });
  box.append(mapEl, bar, down);

  let map: MapLibreMap | null = null;
  let frames: RadarFrames | null = null;
  let ids: string[] = [];
  let cur = 0, timer = 0, onScreen = false, destroyed = false, playing = false;

  const paintBar = () => {
    if (!frames) return;
    const { from, to } = frameClock(frames);
    clock.textContent = `${from} do ${to} · sada ${hhmm(frames.frames[cur].time)}`;
    Array.from(segs.children).forEach((s, i) => s.classList.toggle("on", i === cur));
    play.textContent = playing ? "Zaustavi" : "Pusti";
    play.setAttribute("aria-pressed", String(playing));
  };
  const show = (i: number) => {
    if (map && ids[cur]) map.setPaintProperty(ids[cur], "raster-opacity", 0);
    cur = i;
    if (map && ids[cur]) map.setPaintProperty(ids[cur], "raster-opacity", OPACITY);
    paintBar();
  };
  const tickPlay = () => {
    clearInterval(timer);
    timer = 0;
    if (playing && onScreen && frames) timer = window.setInterval(() => show((cur + 1) % frames!.frames.length), STEP_MS);
  };
  play.addEventListener("click", () => { playing = !playing; tickPlay(); paintBar(); });

  /** New frames replace every radar source and layer; the view starts again on the newest frame. */
  const applyFrames = () => {
    if (!map || !frames || !map.isStyleLoaded()) return;
    for (const id of ids) { map.removeLayer(id); map.removeSource(id); }
    const f = frames;
    cur = f.frames.length - 1;
    ids = f.frames.map((fr, i) => {
      const id = `radar-${fr.time}`;
      map!.addSource(id, { type: "raster", tiles: [radarTileUrl(f.host, fr)], tileSize: 256, maxzoom: RADAR_MAX_ZOOM, attribution: CREDIT_HTML });
      map!.addLayer({ id, type: "raster", source: id, paint: { "raster-opacity": i === cur ? OPACITY : 0, "raster-fade-duration": 0 } }, "roads");
      return id;
    });
    segs.replaceChildren(...f.frames.map(() => h("span")));
    paintBar();
  };

  async function onFrames(f: RadarFrames) {
    frames = f;
    down.hidden = true;
    mapEl.hidden = false;
    bar.hidden = false;
    if (map) { applyFrames(); return; }
    const { Map, Marker } = await import("maplibre-gl");
    if (destroyed || map) return;
    map = new Map({
      container: mapEl,
      style: basemapStyle({ satellite: true }),
      center: [at.lon, at.lat],
      zoom: 7,
      minZoom: 5,
      maxZoom: 9,
      cooperativeGestures: true,
      locale: MAP_TEXT,
      attributionControl: { compact: true },
    });
    const pin = h("div", { class: "mp-pin" }, h("span", { class: "mp-pin-dot" }), h("span", { class: "mp-pin-lb", text: "Vaša parcela" }));
    new Marker({ element: pin, anchor: "left", offset: [-7, 0] }).setLngLat([at.lon, at.lat]).addTo(map);
    map.on("load", applyFrames);
    ro.observe(mapEl);
  }

  const poller = radarPoller({
    fetch: async () => {
      const f = await fetchRadarFrames();
      if (f?.frames.length) return f;
      if (!frames) { mapEl.hidden = true; bar.hidden = true; down.hidden = false; } // keep showing older frames if a refresh fails
      return null;
    },
    onFrames: (f) => void onFrames(f),
    isVisible: () => onScreen && !document.hidden,
  });

  const ro = new ResizeObserver(() => map?.resize());
  let started = false;
  const near = new IntersectionObserver((entries) => {
    if (started || !entries.some((e) => e.isIntersecting)) return;
    started = true;
    near.disconnect();
    onScreen = true; // near counts as on screen for the first fetch; `seen` below takes over
    poller.start();
  }, { rootMargin: "300px" });
  const seen = new IntersectionObserver((entries) => {
    onScreen = entries.some((e) => e.isIntersecting);
    tickPlay();
  });
  near.observe(box);
  seen.observe(box);

  return {
    destroy() {
      destroyed = true;
      poller.stop();
      clearInterval(timer);
      near.disconnect();
      seen.disconnect();
      ro.disconnect();
      map?.remove();
      map = null;
    },
  };
}
