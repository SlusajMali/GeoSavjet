// Moja parcela step 2 radar: RainViewer frames over the satellite basemap, paused on the newest frame until "Pusti".
// The map and the poller start only when the panel nears the viewport; destroy() removes both (one WebGL context).
import type { Map as MapLibreMap } from "maplibre-gl";
import { basemapStyle, MAP_TEXT } from "../map/basemap";
import { fetchRadarFrames, radarPoller, radarTileUrl, RADAR_MAX_ZOOM, RADAR_MIN_REFRESH_MS, type RadarFrames } from "../map/radar";
import { h, prefersReducedMotion } from "./dom";

const hhmm = (t: number) => new Date(t * 1000).toLocaleTimeString("en-GB", { timeZone: "Europe/Podgorica", hour: "2-digit", minute: "2-digit", hour12: false });

/** Local Podgorica window of the frames; the label's "sada" is the newest frame. */
export function frameClock(f: RadarFrames): { from: string; to: string; label: string } {
  const from = hhmm(f.frames[0].time), to = hhmm(f.frames[f.frames.length - 1].time);
  return { from, to, label: `${from} do ${to} · sada ${to}` };
}

/** The play button: a Pusti/Zaustavi toggle, or with reduced motion a plain "next frame" button (no autoplay). */
export function playButton(reduced: boolean, playing: boolean): { label: string; pressed: string | null } {
  return reduced ? { label: "Sljedeći snimak", pressed: null } : { label: playing ? "Zaustavi" : "Pusti", pressed: String(playing) };
}

const STEP_MS = 500;
const OPACITY = 0.7;

export function mountRadar(box: HTMLElement, at: { lon: number; lat: number }): { destroy(): void } {
  const mapEl = h("div", { class: "mp-map-box" });
  const reduced = prefersReducedMotion();
  const play = h("button", { class: "mp-radar-play", attrs: { type: "button" } });
  const segs = h("span", { class: "mp-radar-segs", attrs: { "aria-hidden": "true" } });
  const clock = h("span", { class: "mp-radar-clock" });
  const bar = h("div", { class: "mp-radar-bar", attrs: { hidden: "" } }, play, segs, clock);
  const down = h("p", { class: "mp-radar-down", attrs: { hidden: "" }, text: "Radar trenutno nije dostupan." });
  box.append(mapEl, bar, down);

  let map: MapLibreMap | null = null;
  let frames: RadarFrames | null = null;
  let ids: string[] = [];
  let cur = 0, timer = 0, onScreen = false, destroyed = false, playing = false, fetchedAt = 0;

  const paintBar = () => {
    if (!frames) return;
    const { from, to } = frameClock(frames);
    clock.textContent = `${from} do ${to} · sada ${hhmm(frames.frames[cur].time)}`;
    Array.from(segs.children).forEach((s, i) => s.classList.toggle("on", i === cur));
    const b = playButton(reduced, playing);
    play.textContent = b.label;
    if (b.pressed === null) play.removeAttribute("aria-pressed");
    else play.setAttribute("aria-pressed", b.pressed);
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
    if (playing && onScreen && !document.hidden && frames) timer = window.setInterval(() => show((cur + 1) % frames!.frames.length), STEP_MS);
  };
  play.addEventListener("click", () => {
    if (reduced) { if (frames) show((cur + 1) % frames.frames.length); return; }
    playing = !playing;
    tickPlay();
    paintBar();
  });
  document.addEventListener("visibilitychange", tickPlay);

  /** New frames replace every radar source and layer; the view starts again on the newest frame. */
  const applyFrames = () => {
    if (!map || !frames) return;
    if (!map.isStyleLoaded()) { map.once("idle", applyFrames); return; }
    for (const id of ids) { map.removeLayer(id); map.removeSource(id); }
    const f = frames;
    cur = f.frames.length - 1;
    ids = f.frames.map((fr, i) => {
      const id = `radar-${fr.time}`;
      // no source attribution: the visible "Weather data by RainViewer" link under the map is the credit
      map!.addSource(id, { type: "raster", tiles: [radarTileUrl(f.host, fr)], tileSize: 256, maxzoom: RADAR_MAX_ZOOM });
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
    const m = map;
    m.once("load", applyFrames);
    // compact attribution opens itself on load and covers the map bottom; start it closed, the "i" still opens it
    m.once("idle", () => m.getContainer().querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show"));
    ro.observe(mapEl);
  }

  const poller = radarPoller({
    fetch: async () => {
      fetchedAt = Date.now();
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
    // the poller skips fetches while off screen; back on screen with old frames, fetch now instead of at the next tick
    if (onScreen && started && Date.now() - fetchedAt > RADAR_MIN_REFRESH_MS) { poller.stop(); poller.start(); }
    tickPlay();
  });
  near.observe(box);
  seen.observe(box);

  return {
    destroy() {
      destroyed = true;
      poller.stop();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tickPlay);
      near.disconnect();
      seen.disconnect();
      ro.disconnect();
      map?.remove();
      map = null;
    },
  };
}
