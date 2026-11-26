// Moja parcela step 1 "Danas": template text for today (items, water bar, Zalio sam) and the parcel point on the satellite map.
// Text comes from explain/parcelday, numbers from analysis/parcelday; this file only renders and keeps the Zalio sam state.
import type { Map as MapLibreMap } from "maplibre-gl";
import { addMapTilerLogo, basemapStyle, MAP_TEXT, parcelFitZoom, parcelMaxZoom, parcelSatellite, parcelStartZoom } from "../map/basemap";
import { todayInPodgorica } from "../map/parcel-feed";
import { itemNote, irrigationDefaultMm, todayItems, type DayItem } from "../explain/parcelday";
import { irrigationLine } from "../explain/warnings";
import type { StepContext } from "./mojaparcela";
import { STORAGE_BLOCKED_MP } from "../explain/parcel";
import { h, prefersReducedMotion } from "./dom";
import { mountParcelEditor, showOutline } from "./parcel-draw";
import { diaryPanel, reportPanel } from "./mp-report";
import { captionText, legendEl, setZoneLayer, zoneView, type StatusState } from "./mp-zones";

export type ZalioState = { mm: number; phase: "idle" | "done"; lastMm: number | null };
export type ZalioAction = { type: "inc" | "dec" } | { type: "tapped"; ok: boolean } | { type: "undo" } | { type: "expire" };

const STEP = 5, MIN = 5, MAX = 100, UNDO_MS = 5000, DAY_CAP = 200;

/** Stepper and tap state. While "done" the stepper and a second tap do nothing, until undo or the 5 s expiry. */
export function zalioReduce(s: ZalioState, a: ZalioAction): ZalioState {
  if (a.type === "undo" || a.type === "expire") return { ...s, phase: "idle", lastMm: null };
  if (s.phase === "done") return s;
  if (a.type === "inc") return { ...s, mm: Math.min(MAX, s.mm + STEP) };
  if (a.type === "dec") return { ...s, mm: Math.max(MIN, s.mm - STEP) };
  return a.type === "tapped" && a.ok ? { ...s, phase: "done", lastMm: s.mm } : s;
}

const STALE_DAY = "Osvježavam prognozu za današnji dan.";

/** A forecast cached or left open across midnight describes yesterday; a tap on it must not be filed under that day. */
export const dayIsStale = (forecastToday: string, nowLocal: string) => forecastToday !== nowLocal;

const ZALIO_KINDS = new Set(["now", "soon", "none", "unknown"]);

/** Per host: the parcel map (kept across rerenders of the same parcel), the running undo timer and the open undo window (what the last tap added). */
interface HostState { parcelId: string; mapPanel: HTMLElement; map: MapLibreMap | null; io: IntersectionObserver; ro: ResizeObserver | null; timer: number; undo: { mm: number; added: number } | null; box: HTMLElement; parcel: StepContext["parcel"]; mapP: Promise<MapLibreMap | null> | null; edit: { destroy(): void; bar: HTMLElement } | null; frame: HTMLElement; legend: HTMLElement; cap: HTMLElement; status: StatusState }
const hosts = new WeakMap<HTMLElement, HostState>();

/** Caption, legend and zone squares for the parcel's satellite status; the map part waits until the map exists. */
function paintZones(st: HostState): void {
  const view = st.status.kind === "ok" ? zoneView(st.status.status, st.parcel.polygon) : null;
  st.cap.textContent = captionText(st.status, view, st.parcel.polygon);
  st.legend.hidden = view?.state !== "zones";
  if (st.map) setZoneLayer(st.map, st.frame, view, st.parcel.polygon);
}

/** Called by the shell whenever the status loader changes state (loading, error, loaded). */
export function setTodayZones(host: HTMLElement, status: StatusState): void {
  const st = hosts.get(host);
  if (!st) return;
  st.status = status;
  paintZones(st);
}

/** Removes the map and stops the timers; called by the shell's close() and before a different parcel is drawn. */
export function disposeToday(host: HTMLElement): void {
  const st = hosts.get(host);
  if (!st) return;
  clearTimeout(st.timer);
  st.edit?.destroy();
  st.io.disconnect();
  st.ro?.disconnect();
  st.map?.remove();
  hosts.delete(host);
}

/** Last water share drawn per parcel, so a rerender animates only a changed value and the first draw waits for its reveal. */
const shown = new Map<string, number>();

function itemRow(it: DayItem, share: number | null, prev: number | undefined): HTMLElement {
  const txt = h("div", { class: "mp-it-txt" },
    h("h4", { class: "mp-it-title", text: it.title }),
    h("p", { class: "mp-it-body", text: it.body }));
  const note = itemNote(it);
  if (note) txt.append(h("p", { class: "mp-fine mp-it-note", text: note }));
  if (share !== null) {
    const pct = Math.round(share * 100);
    const fill = h("span", { class: "mp-bar-fill" });
    const to = `scaleX(${Math.min(1, Math.max(0, share))})`;
    fill.style.transform = to;
    const was = prev === undefined ? null : Math.min(1, Math.max(0, prev));
    if (was === null) fill.dataset.first = "";
    else if (was !== Math.min(1, Math.max(0, share)) && !prefersReducedMotion()) fill.animate?.([{ transform: `scaleX(${was})` }, { transform: to }], { duration: 320, easing: "ease-out" });
    txt.append(h("span", { class: "mp-bar", attrs: { role: "img", "aria-label": `Voda u zoni korijena, procjena: oko ${pct} % od pune zemlje` } }, fill));
  }
  return h("li", { class: "mp-it" }, h("span", { class: `mp-tag ${it.tone}`, text: it.tag }), txt);
}

function zalioRow(host: HTMLElement, ctx: StepContext): HTMLElement {
  const { parcel, day, store } = ctx;
  const st = () => hosts.get(host);
  const open = st()?.undo ?? null; // the tap rerenders the step; the row comes back inside its undo window
  let s: ZalioState = open ? { mm: open.mm, phase: "done", lastMm: open.mm } : { mm: irrigationDefaultMm(day.irrigation), phase: "idle", lastMm: null };
  let added = open?.added ?? 0; // what the tap really added (a day total stops at 200), so undo removes exactly that
  const lb = h("span", { class: "lb", text: open ? `Upisano: ${added} mm` : "Zalio sam danas" });
  const btn = h("button", { class: "btn mp-zalio-btn", attrs: { type: "button" } }, lb);
  const value = h("span", { class: "mp-step-val", attrs: { "aria-live": "polite" }, text: `${s.mm} mm` });
  const less = h("button", { class: "mp-step-btn", attrs: { type: "button", "aria-label": "Manje" }, text: "−" });
  const more = h("button", { class: "mp-step-btn", attrs: { type: "button", "aria-label": "Više" }, text: "+" });
  const fine = h("p", { class: "mp-fine mp-zalio-note", text: "Jedan dodir upisuje količinu, a vodni bilans je odmah uračunat." });
  const msg = h("p", { class: "mp-zalio-msg", attrs: { "aria-live": "polite" } });
  const undo = h("button", { class: "mp-link", attrs: { type: "button", hidden: "" }, text: "Poništi" });

  const paint = () => {
    value.textContent = `${s.mm} mm`;
    less.disabled = s.phase === "done" || s.mm <= MIN;
    more.disabled = s.phase === "done" || s.mm >= MAX;
    btn.disabled = s.phase === "done";
    undo.hidden = s.phase !== "done";
  };

  less.addEventListener("click", () => { s = zalioReduce(s, { type: "dec" }); paint(); });
  more.addEventListener("click", () => { s = zalioReduce(s, { type: "inc" }); paint(); });
  btn.addEventListener("click", () => {
    if (s.phase === "done") return;
    if (dayIsStale(day.today, todayInPodgorica())) { ctx.reload(STALE_DAY); return; }
    const before = store.get(parcel.id)?.irrigations?.find((e) => e.date === day.today)?.mm ?? 0;
    // the date is the forecast's local day; the "not in the future" check uses Podgorica's date, never UTC
    const ok = before < DAY_CAP && store.addIrrigation(parcel.id, day.today, s.mm, todayInPodgorica());
    s = zalioReduce(s, { type: "tapped", ok });
    if (!ok) { msg.textContent = before >= DAY_CAP ? `Za danas je već upisano ${DAY_CAP} mm.` : STORAGE_BLOCKED_MP; paint(); return; }
    added = Math.min(s.mm, DAY_CAP - before);
    const h0 = st();
    if (h0) {
      h0.undo = { mm: s.mm, added };
      clearTimeout(h0.timer);
      h0.timer = window.setTimeout(() => { h0.undo = null; ctx.rerender(); }, UNDO_MS);
    }
    ctx.rerender(); // items, bar and verdict count the tap at once; the Poništi window stays open
  });
  undo.addEventListener("click", () => {
    if (!store.removeIrrigation(parcel.id, day.today, added)) { msg.textContent = "Poništavanje nije uspjelo, upis je ostao sačuvan."; return; } // the undo window keeps running
    const h0 = st();
    if (h0) { clearTimeout(h0.timer); h0.undo = null; }
    ctx.rerender();
  });
  paint();
  return h("div", { class: "mp-zalio" },
    h("div", { class: "mp-zalio-row" }, btn, h("div", { class: "mp-stepper" }, less, value, more), fine),
    h("p", { class: "mp-zalio-after" }, msg, undo));
}

/** Creates the map once; null when the host was closed or another parcel opened while the library loaded. */
function openMap(host: HTMLElement, st: HostState): Promise<MapLibreMap | null> {
  return (st.mapP ??= (async () => {
    const p = st.parcel;
    const { Map, Marker } = await import("maplibre-gl");
    if (hosts.get(host) !== st) return null;
    const m = new Map({
      container: st.box,
      style: basemapStyle({ satellite: true, parcel: true }),
      center: [p.lon, p.lat],
      zoom: parcelStartZoom(), // EOX (no key) stops at z13, MapTiler goes on
      maxZoom: parcelMaxZoom(),
      interactive: false,
      locale: MAP_TEXT,
      attributionControl: { compact: true },
    });
    st.map = m;
    const pin = h("div", { class: "mp-pin" }, h("span", { class: "mp-pin-dot" }), h("span", { class: "mp-pin-lb", text: "Vaša parcela" }));
    new Marker({ element: pin, anchor: "left", offset: [-7, 0] }).setLngLat([p.lon, p.lat]).addTo(m);
    // the shared basemap greys the imagery for dark pages; on this map the real colours help the eye
    addMapTilerLogo(m);
    m.once("load", () => { for (const id of parcelSatellite() ? ["sat", "satmt"] : ["sat"]) if (m.getLayer(id)) { m.setPaintProperty(id, "raster-saturation", 0.35); m.setPaintProperty(id, "raster-brightness-max", 1); m.setPaintProperty(id, "raster-contrast", 0.2); } });
    showOutline(m, p.polygon);
    paintZones(st);
    if (p.polygon) { const xs = p.polygon.map((c) => c[0]), ys = p.polygon.map((c) => c[1]); m.fitBounds([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]], { padding: { top: 24, left: 24, right: 24, bottom: 96 }, maxZoom: parcelFitZoom(), duration: 0 }); } // bottom padding leaves room for the one-row zone legend
    // compact attribution opens itself on load and covers the map bottom; start it closed, the "i" still opens it
    m.once("idle", () => m.getContainer().querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show"));
    st.ro = new ResizeObserver(() => st.map?.resize());
    st.ro.observe(st.box);
    return m;
  })());
}

function mapPanel(host: HTMLElement, ctx: StepContext): HostState {
  const box = h("div", { class: "mp-map-box" });
  const legend = legendEl();
  const frame = h("div", { class: "mp-map-frame" }, box, legend);
  const cap = h("p", { class: "mp-fine" });
  const panel = h("div", { class: "mp-glass mp-panel mp-map" }, frame, cap);
  const st: HostState = { parcelId: ctx.parcel.id, mapPanel: panel, map: null, io: null as unknown as IntersectionObserver, ro: null, timer: 0, undo: null, box, parcel: ctx.parcel, mapP: null, edit: null, frame, legend, cap, status: { kind: "loading" } };
  paintZones(st);
  st.io = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) { st.io.disconnect(); void openMap(host, st); } }, { rootMargin: "200px" });
  st.io.observe(panel);
  return st;
}

export function renderToday(host: HTMLElement, ctx: StepContext): void {
  const { day } = ctx;
  let st = hosts.get(host);
  if (st && st.parcelId !== ctx.parcel.id) { disposeToday(host); st = undefined; }
  if (!st) { st = mapPanel(host, ctx); hosts.set(host, st); }
  st.edit?.destroy(); st.edit = null; // a rerender (save, reload) ends an open outline editor
  paintZones(st); // and brings the zone squares back
  st.parcel = ctx.parcel;
  if (st.map) showOutline(st.map, ctx.parcel.polygon);

  const irr = day.irrigation;
  const share = "soilWaterShare" in irr ? irr.soilWaterShare : null;
  // frost, heat and disease risk are said once, in the daily report; this panel keeps only the soil and watering state
  const items = todayItems(day).filter((it) => it.kind === "irrigation").map((it) => itemRow(it, it.kind === "irrigation" ? share : null, shown.get(ctx.parcel.id)));
  if (share !== null) shown.set(ctx.parcel.id, share);

  const panel = h("div", { class: "mp-glass mp-panel mp-today" },
    h("h3", { class: "mp-h", text: "Stanje i zalivanje" }),
    items.length ? h("ul", { class: "mp-items" }, ...items) : h("p", { class: "mp-it-body mp-state-line", text: irrigationLine(irr) }));
  if (ZALIO_KINDS.has(irr.kind)) panel.append(zalioRow(host, ctx));

  host.removeAttribute("aria-busy");
  host.replaceChildren(reportPanel(ctx), st.mapPanel, panel, diaryPanel(ctx));
}

/** Swaps the Danas panel for the corner editor on the live map; the map becomes pannable while it is open. */
export async function editOutline(host: HTMLElement, ctx: StepContext): Promise<void> {
  const st = hosts.get(host);
  if (!st || st.parcelId !== ctx.parcel.id || st.edit) return;
  const map = await openMap(host, st);
  if (!map || hosts.get(host) !== st || st.edit) return;
  const slot = h("div", { class: "mp-edit-slot" });
  const refocus = () => requestAnimationFrame(() => document.querySelector<HTMLElement>(".mp-edit-btn")?.focus({ preventScroll: true }));
  const back = () => { st.edit?.destroy(); st.edit = null; ctx.rerender(); refocus(); };
  st.edit = mountParcelEditor(map, {
    panel: slot,
    initial: ctx.parcel.polygon,
    onSave: (p) => { if (!ctx.store.setPolygon(ctx.parcel.id, p)) return false; ctx.rerender(); refocus(); },
    onCancel: back,
  });
  setZoneLayer(map, st.frame, null); // the editor draws its own corners on the bare map
  st.legend.hidden = true;
  host.replaceChildren(slot.firstElementChild!, st.mapPanel, st.edit.bar);
  slot.firstElementChild!.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
}
