// Moja parcela: the live parcel map (satellite, season cells, season switch, legend; one element that moves between the
// Granica strip and Sezona) with the outline editor, and the "Danas" section (verdict, three items with Zalio sam, the rest under "Više").
// Text comes from explain/parcelday, numbers from analysis/parcelday; this file only renders and keeps the Zalio sam state.
import type { Map as MapLibreMap } from "maplibre-gl";
import { addMapTilerLogo, basemapStyle, MAP_TEXT, parcelMaxZoom, parcelSatellite, parcelStartZoom } from "../map/basemap";
import { todayInPodgorica } from "../map/parcel-feed";
import { itemNote, irrigationDefaultMm, todayItems, type DayItem } from "../explain/parcelday";
import { irrigationLine } from "../explain/warnings";
import type { StepContext } from "./mojaparcela";
import { STORAGE_BLOCKED_MP } from "../explain/parcel";
import type { SavedParcel, parcelStore } from "../data/parcels";
import { h, prefersReducedMotion } from "./dom";
import { mountParcelEditor, showOutline } from "./parcel-draw";
import { reportView } from "./mp-report";
import { foldMore } from "./mp-week";
import { kakoZnamo } from "./kakoznamo";
import { captionText, legendEl, setZoneLayer, ZONE_RAMP, zoneView, type StatusState } from "./mp-zones";
import { cellTip, plantOf, setPlantLayer, type Plant } from "./mp-plant";
import { plantAllButton, plantKey, plantLegend } from "../explain/cropstatus";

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

/** Per host (#mp-granica): the parcel map, kept across rerenders and moves of the same parcel. */
interface HostState { parcelId: string; mapPanel: HTMLElement; map: MapLibreMap | null; io: IntersectionObserver; ro: ResizeObserver | null; box: HTMLElement; parcel: SavedParcel; mapP: Promise<MapLibreMap | null> | null; edit: { destroy(): void; bar: HTMLElement } | null; frame: HTMLElement; legend: HTMLElement; cap: HTMLElement; status: StatusState;
  /** Season cells: the view, the chosen season ("all" or a year), the switch, its legend and the hover line. */
  plant: Plant | null; year: string; yrs: HTMLElement; plantLegend: HTMLElement; tip: HTMLElement; drawbar: HTMLElement }
const hosts = new WeakMap<HTMLElement, HostState>();
/** Per Danas host: the running undo timer and the open undo window (what the last tap added). */
const undos = new WeakMap<HTMLElement, { timer: number; undo: { mm: number; added: number } | null }>();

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

/** Called by the shell whenever the status loader changes state (loading, error, loaded). */
export function setTodayZones(host: HTMLElement, status: StatusState): void {
  const st = hosts.get(host);
  if (!st) return;
  st.status = status;
  paintZones(st);
}

/** Removes the map and stops the timers; called by the shell's close() and before a different parcel is drawn. */
export function disposeToday(host: HTMLElement): void {
  clearTimeout(undos.get(host)?.timer);
  undos.delete(host);
  const st = hosts.get(host);
  if (!st) return;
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
  if (!undos.has(host)) undos.set(host, { timer: 0, undo: null });
  const st = () => undos.get(host);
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

function mapPanel(host: HTMLElement, parcel: SavedParcel): HostState {
  const box = h("div", { class: "mp-map-box" });
  const legend = legendEl();
  const yrs = h("div", { class: "mpk-chip mpk-yrs", attrs: { role: "group", "aria-label": "Sezona", hidden: "" } });
  const plantLegendEl = h("div", { class: "mpk-chip mpk-legend", attrs: { hidden: "" } });
  const tip = h("div", { class: "mpk-chip mpk-tip", attrs: { hidden: "" } });
  const frame = h("div", { class: "mp-map-frame" }, box, legend, yrs, plantLegendEl, tip);
  const cap = h("p", { class: "mp-fine mp-map-cap" });
  const drawbar = h("div", { class: "mp-drawbar" });
  const panel = h("div", { class: "mp-panel mp-map" }, frame, cap, drawbar); // always inside a glass section, no box in a box
  const st: HostState = { parcelId: parcel.id, mapPanel: panel, map: null, io: null as unknown as IntersectionObserver, ro: null, box, parcel, mapP: null, edit: null, frame, legend, cap, status: { kind: "loading" }, plant: null, year: "all", yrs, plantLegend: plantLegendEl, tip, drawbar };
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

/** The live map panel for this parcel (created once, kept across rerenders and moves); repaints its zones and outline. Needs no forecast. */
export function kartaPanel(host: HTMLElement, parcel: SavedParcel): HTMLElement {
  let st = hosts.get(host);
  if (st && st.parcelId !== parcel.id) { disposeToday(host); st = undefined; }
  if (!st) { st = mapPanel(host, parcel); hosts.set(host, st); }
  st.parcel = parcel;
  if (st.edit) return st.mapPanel; // the editor keeps its bare map until it closes
  if (st.map) showOutline(st.map, parcel.polygon); // first: it brings the outline fill back, the zone layers then hide it
  paintZones(st);
  return st.mapPanel;
}

/** Danas: lead (verdict) and the three items with the water bar and Zalio sam; the full report and the diary under "Više". */
export function renderToday(danas: HTMLElement, ctx: StepContext, diary: HTMLElement): void {
  const { day } = ctx;
  const irr = day.irrigation;
  const share = "soilWaterShare" in irr ? irr.soilWaterShare : null;
  const all = todayItems(day);
  const items = all.map((it) => itemRow(it, it.kind === "irrigation" ? share : null, shown.get(ctx.parcel.id)));
  if (share !== null) shown.set(ctx.parcel.id, share);
  const list = h("ul", { class: "mp-items" }, ...items);
  const right = h("div", { class: "mpa-side" }, list);
  if (!all.some((it) => it.kind === "irrigation")) right.append(h("p", { class: "mp-it-body mp-state-line", text: irrigationLine(irr) }));
  if (ZALIO_KINDS.has(irr.kind)) {
    const zalio = zalioRow(danas, ctx), i = all.findIndex((it) => it.kind === "irrigation");
    if (i >= 0) items[i].querySelector(".mp-it-txt")!.append(zalio); else right.append(zalio);
  }
  const r = reportView(ctx);
  const panel = h("div", { class: "mp-glass mp-panel mpa" },
    h("div", { class: "mpa-row" },
      h("div", { class: "mpa-lead" }, h("h3", { class: "mp-h", attrs: { id: "h-mp-danas" }, text: "Danas" }), h("p", { class: "mp-verdict", text: r.verdict }), h("p", { class: "mp-fine", text: r.dateLine })),
      right),
    h("div", { class: "mpa-foot" }, foldMore(danas, "Više: cijeli izvještaj, dnevnik i zaštita", r.body, diary), kakoZnamo("mp-danas")));
  danas.removeAttribute("aria-busy");
  danas.replaceChildren(panel);
}

/** Opens the corner editor under the map; the map becomes pannable while it is open. `done` runs after Sačuvaj or Odustani.
 * False when the map could not open (closed, or another parcel opened meanwhile). Needs no forecast. */
export async function editOutline(host: HTMLElement, o: { parcel: SavedParcel; store: ReturnType<typeof parcelStore>; done(): void }): Promise<boolean> {
  const st = hosts.get(host);
  if (!st || st.parcelId !== o.parcel.id || st.edit) return false;
  const map = await openMap(host, st);
  if (!map || hosts.get(host) !== st || st.edit) return false;
  const slot = h("div", { class: "mp-edit-slot" });
  const end = () => {
    st.edit?.destroy(); st.edit = null;
    st.drawbar.replaceChildren();
    o.done(); // repaints the strip and moves the map back; kartaPanel brings the zone squares back
    requestAnimationFrame(() => document.querySelector<HTMLElement>(".mp-edit-btn")?.focus({ preventScroll: true }));
  };
  st.edit = mountParcelEditor(map, {
    panel: slot,
    initial: o.parcel.polygon,
    onSave: (p) => { if (!o.store.setPolygon(o.parcel.id, p)) return false; end(); },
    onCancel: end,
  });
  setZoneLayer(map, st.frame, null); // the editor draws its own corners on the bare map
  setPlantLayer(map, null, st.year);
  st.legend.hidden = st.yrs.hidden = st.plantLegend.hidden = st.tip.hidden = true;
  st.cap.hidden = true;
  const ed = slot.firstElementChild as HTMLElement;
  ed.classList.remove("mp-glass", "mp-panel"); // sits inside the map panel, no box in a box
  st.drawbar.replaceChildren(ed, st.edit.bar);
  ed.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
  return true;
}
