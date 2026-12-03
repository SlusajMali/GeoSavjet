// Moja parcela "Karta" and "Danas": the big satellite map with the season cells, the draw step and the size line, then the
// daily report and the watering state (items, water bar, Zalio sam).
// Text comes from explain/parcelday, numbers from analysis/parcelday; this file only renders and keeps the Zalio sam state.
import type { Map as MapLibreMap } from "maplibre-gl";
import { addMapTilerLogo, basemapStyle, MAP_TEXT, parcelMaxZoom, parcelSatellite, parcelStartZoom } from "../map/basemap";
import { todayInPodgorica } from "../map/parcel-feed";
import { itemNote, irrigationDefaultMm, todayItems, type DayItem } from "../explain/parcelday";
import { irrigationLine } from "../explain/warnings";
import type { StepContext } from "./mojaparcela";
import { STORAGE_BLOCKED_MP } from "../explain/parcel";
import { h, prefersReducedMotion } from "./dom";
import { mountParcelEditor, showOutline } from "./parcel-draw";
import { diaryPanel, reportPanel } from "./mp-report";
import { captionText, legendEl, setZoneLayer, ZONE_RAMP, zoneView, type StatusState } from "./mp-zones";
import { cellTip, plantOf, setPlantLayer, type Plant } from "./mp-plant";
import { plantAllButton, plantKey, plantLegend } from "../explain/cropstatus";
import { polygonAreaHa } from "../analysis/polygon";
import { parcelGrid } from "../map/cropstatus-feed";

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
interface HostState { parcelId: string; mapPanel: HTMLElement; map: MapLibreMap | null; io: IntersectionObserver; ro: ResizeObserver | null; timer: number; undo: { mm: number; added: number } | null; box: HTMLElement; parcel: StepContext["parcel"]; mapP: Promise<MapLibreMap | null> | null; edit: { destroy(): void; bar: HTMLElement } | null; frame: HTMLElement; legend: HTMLElement; cap: HTMLElement; status: StatusState;
  /** Season cells: the view, the chosen season ("all" or a year), the switch, its legend and the hover line. */
  plant: Plant | null; year: string; yrs: HTMLElement; plantLegend: HTMLElement; tip: HTMLElement; drawbar: HTMLElement }
const hosts = new WeakMap<HTMLElement, HostState>();

const DRAW_HOW = "Nacrtajte granicu svoje zemlje: kliknite uglove na karti, pa Sačuvaj.";
const dot = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");

/** Season switch and legend for the season cells; rebuilt when the seasons change. */
function paintPlantChrome(st: HostState): void {
  const p = st.plant;
  st.yrs.hidden = st.plantLegend.hidden = !p;
  if (!p) { st.tip.hidden = true; return; }
  const keys = ["all", ...p.view.years];
  if (!keys.includes(st.year)) st.year = "all";
  st.yrs.replaceChildren(...keys.map((k) => {
    const b = h("button", { attrs: { type: "button", "aria-pressed": String(k === st.year) }, text: k === "all" ? plantAllButton(p.view.years.length) : k });
    b.addEventListener("click", () => { st.year = k; paintPlantChrome(st); if (st.map) setPlantLayer(st.map, p, k); });
    return b;
  }));
  st.plantLegend.replaceChildren(
    h("p", { text: plantLegend(p.view.years, st.year === "all" ? null : st.year) }),
    h("span", { class: "mpk-ramp", attrs: { style: `background:linear-gradient(90deg,${ZONE_RAMP.join(",")})`, "aria-hidden": "true" } }),
    h("p", { class: "mpk-ends" }, h("span", { text: "slabije" }), h("span", { text: "prosjek" }), h("span", { text: "jače" })),
    h("p", { class: "mpk-key" }, h("i", { attrs: { "aria-hidden": "true" } }), plantKey(p.view.years.length)));
}

/** Caption, legend and zone squares for the parcel's satellite status; the map part waits until the map exists. Season cells win over the latest scene. */
function paintZones(st: HostState): void {
  st.plant = st.parcel.polygon ? plantOf(st.status) : null;
  const view = !st.plant && st.status.kind === "ok" ? zoneView(st.status.status, st.parcel.polygon) : null;
  st.cap.textContent = st.plant ? "" : captionText(st.status, view, st.parcel.polygon);
  st.cap.hidden = !st.cap.textContent;
  st.legend.hidden = view?.state !== "zones";
  paintPlantChrome(st);
  if (st.map) {
    setZoneLayer(st.map, st.frame, view, st.parcel.polygon);
    setPlantLayer(st.map, st.plant, st.year);
    if (st.plant) st.frame.classList.add("mpz-on");
  }
}

/** Draw step under the map: one instruction, the draw button and the size line (analysed area against the one-cell point read). */
function paintDrawbar(st: HostState, draw: () => void): void {
  const poly = st.parcel.polygon;
  const btn = h("button", { class: "btn ghost mp-edit-btn", attrs: { type: "button" }, text: poly ? "Uredi granicu" : "Nacrtaj granicu" });
  btn.addEventListener("click", draw);
  const cellsIn = poly ? parcelGrid(st.parcel).inside.reduce((n, v) => n + v, 0) : 1;
  const m2 = poly ? polygonAreaHa(poly) * 10_000 : 0;
  const span = (big: string, small: string) => h("span", {}, h("b", { text: big }), small);
  st.drawbar.replaceChildren(
    h("p", { class: "mp-how", text: DRAW_HOW }),
    h("p", { class: "mp-draw-acts" }, btn),
    h("p", { class: "mp-size" },
      poly ? span(`${(m2 / 10_000).toFixed(1).replace(".", ",")} ha`, `${dot(m2)} m² unutar vaše granice`) : span("Granica nije ucrtana", "zato čitamo samo tačku na karti"),
      span(`${cellsIn} ${cellsIn === 1 ? "kvadrat" : "kvadrata"}`, poly ? "od 20 x 20 m, toliko satelit vidi u njoj" : "od 20 x 20 m oko tačke"),
      span("400 m²", "bez granice čitamo samo jedan kvadrat oko tačke")));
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
    if (p.polygon) { const xs = p.polygon.map((c) => c[0]), ys = p.polygon.map((c) => c[1]); const phone = st.box.clientWidth < 700; m.fitBounds([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]], { padding: phone ? { top: 64, left: 16, right: 16, bottom: 196 } : { top: 64, left: 40, right: 340, bottom: 40 }, maxZoom: parcelMaxZoom(), duration: 0 }); } // the big map frames the outline as close as the imagery allows; room for the season switch (top) and the legend (bottom right, full width on a phone)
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
  const yrs = h("div", { class: "mpk-chip mpk-yrs", attrs: { role: "group", "aria-label": "Sezona", hidden: "" } });
  const plantLegendEl = h("div", { class: "mpk-chip mpk-legend", attrs: { hidden: "" } });
  const tip = h("div", { class: "mpk-chip mpk-tip", attrs: { hidden: "" } });
  const frame = h("div", { class: "mp-map-frame" }, box, legend, yrs, plantLegendEl, tip);
  const cap = h("p", { class: "mp-fine mp-map-cap" });
  const drawbar = h("div", { class: "mp-drawbar" });
  const panel = h("div", { class: "mp-glass mp-panel mp-map" }, frame, cap, drawbar);
  const st: HostState = { parcelId: ctx.parcel.id, mapPanel: panel, map: null, io: null as unknown as IntersectionObserver, ro: null, timer: 0, undo: null, box, parcel: ctx.parcel, mapP: null, edit: null, frame, legend, cap, status: { kind: "loading" }, plant: null, year: "all", yrs, plantLegend: plantLegendEl, tip, drawbar };
  paintZones(st);
  // hover (or tap) on a season cell: its value in every season
  const hover = (e: PointerEvent) => {
    if (!st.map || !st.plant || st.edit) { tip.hidden = true; return; }
    const r = frame.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, ll = st.map.unproject([x, y]);
    const t = cellTip(st.plant, ll.lng, ll.lat);
    tip.hidden = !t;
    if (!t) return;
    tip.textContent = t;
    tip.style.transform = `translate(${Math.max(8, Math.min(x + 14, r.width - tip.offsetWidth - 8))}px,${Math.max(8, Math.min(y + 14, r.height - tip.offsetHeight - 8))}px)`;
  };
  frame.addEventListener("pointermove", hover);
  frame.addEventListener("pointerdown", hover); // a tap shows the same line on a phone
  frame.addEventListener("pointerleave", () => { tip.hidden = true; });
  st.io = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) { st.io.disconnect(); void openMap(host, st); } }, { rootMargin: "200px" });
  st.io.observe(panel);
  return st;
}

/** Karta: the map panel (kept across rerenders of one parcel). Danas: the "Gdje saditi" panel, the daily report and the watering state. */
export function renderToday(host: HTMLElement, danas: HTMLElement, gdje: HTMLElement, ctx: StepContext, draw: () => void): void {
  const { day } = ctx;
  let st = hosts.get(host);
  if (st && st.parcelId !== ctx.parcel.id) { disposeToday(host); st = undefined; }
  if (!st) { st = mapPanel(host, ctx); hosts.set(host, st); }
  st.edit?.destroy(); st.edit = null; // a rerender (save, reload) ends an open outline editor
  st.parcel = ctx.parcel;
  paintZones(st); // and brings the zone squares back
  paintDrawbar(st, draw);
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
  panel.append(diaryPanel(ctx));

  host.removeAttribute("aria-busy");
  danas.removeAttribute("aria-busy");
  if (host.firstElementChild !== st.mapPanel) host.replaceChildren(st.mapPanel);
  danas.replaceChildren(gdje, reportPanel(ctx), panel);
}

/** Opens the corner editor in the draw step under the map; the map becomes pannable while it is open. */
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
  setPlantLayer(map, null, st.year);
  st.legend.hidden = st.yrs.hidden = st.plantLegend.hidden = st.tip.hidden = true;
  const ed = slot.firstElementChild as HTMLElement;
  ed.classList.remove("mp-glass", "mp-panel"); // sits inside the map panel, no box in a box
  st.drawbar.replaceChildren(ed, st.edit.bar);
  ed.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
}
