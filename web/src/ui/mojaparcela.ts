// "Moja parcela" (redesign A, owner 2026-12-08): one saved parcel over a still star sky. This file renders the shell (header,
// parcel switcher, step nav, loading and error states) and places the live map: the Granica strip (#mp-granica) holds it while
// there is no outline or while the outline is edited, Sezona (#mp-sezona) otherwise. Danas and 7 dana need the forecast; the strip,
// the editor, Sezona and the diary do not.
// Nothing here touches the DOM at import time.
import type { Shell } from "../site/shell";
import { parcelStore, type SavedParcel } from "../data/parcels";
import { balanceIrrigations, diaryStore, withIrrigations, type DiaryEntry } from "../data/diary";
import { parcelDay, type ParcelDay } from "../analysis/parcelday";
import { loadParcelFeed, todayInPodgorica, type ParcelFeed } from "../map/parcel-feed";
import { ADVISOR_NOTE } from "../explain/warnings";
import { drawStars } from "./mp-stars";
import { disposeToday, editOutline, kartaPanel, renderToday, setTodayZones } from "./mp-today";
import { mapAtTop, renderGranica } from "./mp-granica";
import { foldMore } from "./mp-week";
import { renderSezona, type StatusState } from "./mp-zones";
import { renderGdje } from "./mp-plant";
import { loadParcelStatus, StatusError } from "../map/cropstatus-feed";
import { polygonAreaHa } from "../analysis/polygon";
import { renderWeek } from "./mp-week";
import { disposeDiary, renderDiary } from "./mp-diary";
import { bindStepNav, watchReveal } from "./mp-motion";
import { STORAGE_BLOCKED_MP } from "../explain/parcel";
import { h, prefersReducedMotion } from "./dom";
import { latestOnly, STALE } from "./latest";
import "./mojaparcela.css";

export interface MojaParcelaDeps {
  store: ReturnType<typeof parcelStore>;
  diary: ReturnType<typeof diaryStore>;
  cropLabel(id: string): string;
  muniName(slug: string): string;
  known(p: SavedParcel): boolean;
  shell: Shell;
  go(id: "parcela" | "kultura"): void;
  feed?: typeof loadParcelFeed;
  status?: typeof loadParcelStatus;
  /** Called after the open parcel, or the list of saved parcels, changed. */
  onChange?(): void;
}

export interface StepContext {
  parcel: SavedParcel; day: ParcelDay; feed: ParcelFeed; store: MojaParcelaDeps["store"]; rerender(): void; reload(note?: string): void;
  /** Diary entries plus the Zalio sam log as navodnjavanje entries, newest first. */
  entries: DiaryEntry[];
  cropLabel(id: string): string; muniName(slug: string): string;
}

const LOADING = "Učitavamo prognozu za vašu parcelu...";
const GONE = "Ova parcela više nije sačuvana.";
const NO_FORECAST = "Prognoza trenutno nije dostupna. Pokušajte ponovo za nekoliko minuta.";
const WEEKDAY = ["nedjelja", "ponedjeljak", "utorak", "srijeda", "četvrtak", "petak", "subota"];
const longDate = (iso: string) => `${WEEKDAY[new Date(`${iso}T12:00:00Z`).getUTCDay()]}, ${Number(iso.slice(8, 10))}. ${Number(iso.slice(5, 7))}. ${iso.slice(0, 4)}.`;
const STEPS = [["mp-danas", "Danas"], ["mp-7dana", "Narednih 7 dana"]] as const;

export function mountMojaParcela(root: HTMLElement, deps: MojaParcelaDeps): { open(id: string): void; close(): void } {
  const { store, cropLabel, muniName, known, shell } = deps;
  const q = <E extends HTMLElement = HTMLElement>(sel: string) => root.querySelector<E>(sel)!;
  const sky = q<HTMLCanvasElement>(".mp-sky");
  const line = q("#mp-line"), date = q("#mp-date"), blocked = q("#mp-blocked");
  const switchBtn = q<HTMLButtonElement>("#mp-switch"), panel = q("#mp-parcele");
  const hosts = STEPS.map(([id]) => q(`#${id}`));
  const granica = q("#mp-granica"), sezona = q("#mp-sezona");
  const dnevnik = h("div", { class: "mpa-diary", attrs: { id: "mp-dnevnik" } }); // folded in Danas "Više", drawn without the forecast
  const nav = q(".mp-nav");
  const only = latestOnly<ParcelFeed>();
  let current: string | null = null;
  let cached: ParcelFeed | null = null;
  let editing = false; // the outline editor is open (the map sits in the strip)
  let disposeWeek = () => {}; // removes the radar map and stops its poller

  q("#mp-foot").append(`${ADVISOR_NOTE} `,
    h("a", { text: "Weather data by Open-Meteo.com", attrs: { href: "https://open-meteo.com/", target: "_blank", rel: "noopener" } }), " (",
    h("a", { text: "CC BY 4.0", attrs: { href: "https://creativecommons.org/licenses/by/4.0/", target: "_blank", rel: "noopener" } }), "), ECMWF IFS ensemble.");

  // ---- stars: drawn on open, redrawn when the width changes or the height moves more than 5 % (a stretched sky looks worse)
  let skyTimer = 0, skyW = 0, skyH = 0;
  const drawSky = () => { const r = root.getBoundingClientRect(); skyW = r.width; skyH = r.height; drawStars(sky); };
  const skyRO = new ResizeObserver(() => {
    const { width, height } = root.getBoundingClientRect();
    if (root.hidden || (width === skyW && Math.abs(height - skyH) <= skyH * 0.05)) return;
    clearTimeout(skyTimer);
    skyTimer = window.setTimeout(drawSky, 200);
  });
  skyRO.observe(root);

  let stopReveal: (() => void) | null = null, stopNav: (() => void) | null = null;

  // ---- satellite status: one load per parcel and outline, shown on the Danas map and in Sezona; an old load is aborted
  let statusCtl: AbortController | null = null;
  let statusKey = "";
  let lastStatus: StatusState = { kind: "loading" };
  const keyOf = (p: SavedParcel) => `${p.id}|${p.lon},${p.lat}|${p.polygon?.join(";") ?? ""}`;
  function showStatus(st: StatusState) { lastStatus = st; paintParcel(); }
  /** Strip and Sezona, with the live map in the one place it belongs now. */
  function paintParcel() {
    const parcel = current ? store.get(current) : null;
    if (!parcel) return;
    const map = kartaPanel(granica, parcel), top = mapAtTop(editing, !!parcel.polygon);
    const retry = () => startStatus(parcel);
    renderGranica(granica, parcel, top ? map : null, editing, drawOutline);
    const g = h("div", { class: "mpg" });
    renderGdje(g, lastStatus, !!parcel.polygon, { retry });
    renderSezona(sezona, lastStatus, parcel.polygon, todayInPodgorica(), { retry, map: top ? null : map, gdje: g });
    setTodayZones(granica, lastStatus);
  }
  function stopStatus() { statusCtl?.abort(); statusCtl = null; statusKey = ""; }
  function startStatus(parcel: SavedParcel) {
    statusCtl?.abort();
    const ctl = (statusCtl = new AbortController());
    statusKey = keyOf(parcel);
    showStatus({ kind: "loading" });
    (deps.status ?? loadParcelStatus)(parcel, ctl.signal).then(
      (status) => { if (!ctl.signal.aborted && current === parcel.id) showStatus({ kind: "ok", status }); },
      (e) => { if (!ctl.signal.aborted && current === parcel.id) showStatus({ kind: "error", code: e instanceof StatusError ? e.code : "all-failed" }); },
    );
  }
  /** Opens the outline editor in the strip; works before the forecast has loaded. */
  async function drawOutline() {
    const parcel = current ? store.get(current) : null;
    if (!parcel || editing) return;
    editing = true;
    paintParcel();
    granica.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
    const opened = await editOutline(granica, { parcel, store, done: () => {
      editing = false;
      const p = current ? store.get(current) : null;
      if (!p) return;
      line.textContent = headLine(p);
      if (keyOf(p) !== statusKey) startStatus(p); // a new outline needs new zones; startStatus repaints
      else paintParcel();
      rerender();
    } });
    if (!opened && current === parcel.id) { editing = false; paintParcel(); }
  }

  // ---- step hosts
  const heading = (i: number) => h("h3", { class: "mp-h", attrs: { id: `h-${STEPS[i][0]}` }, text: STEPS[i][1] });
  function paintState(kind: "loading" | "error", note = LOADING) {
    hosts.forEach((host, i) => {
      const body = h("div", { class: "mp-glass mp-state" }, heading(i), h("p", { class: "mp-fine", text: kind === "loading" ? note : NO_FORECAST }));
      if (i === 0) body.append(h("div", { class: "mpa-foot" }, foldMore(host, "Više: dnevnik", dnevnik))); // the diary works without the forecast
      if (kind === "loading") host.setAttribute("aria-busy", "true");
      else host.removeAttribute("aria-busy");
      if (kind === "error" && i === 0) {
        const retry = h("button", { class: "btn ghost", attrs: { type: "button" }, text: "Pokušaj ponovo" });
        retry.addEventListener("click", () => void load());
        body.append(retry);
      }
      host.replaceChildren(body);
    });
  }

  /** The diary needs no forecast, so it draws as soon as a parcel is open and after every change to it. */
  function renderDiaryStep(parcel: SavedParcel) {
    renderDiary(dnevnik, { parcel, diary: deps.diary, today: todayInPodgorica(), label: parcel.name ?? cropLabel(parcel.cropId).toLowerCase(), changed: () => (cached ? rerender() : renderDiaryStep(parcel)) });
  }

  /** Danas and week from the cached feed and the stored irrigations, no new fetch. */
  function rerender() {
    const parcel = current ? store.get(current) : null;
    if (!parcel || !cached) return;
    const stored = deps.diary.list(parcel.id);
    const day = parcelDay(cached, parcel.cropId, balanceIrrigations(parcel.irrigations ?? [], stored));
    if (!day) { paintState("error"); return; }
    const ctx: StepContext = { parcel, day, feed: cached, store, rerender, reload: (note?: string) => void load(note), entries: withIrrigations(parcel.id, stored, parcel.irrigations), cropLabel, muniName };
    line.textContent = headLine(parcel);
    renderDiaryStep(parcel);
    renderToday(hosts[0], ctx, dnevnik);
    disposeWeek = renderWeek(hosts[1], ctx);
  }

  async function load(note = LOADING) {
    const parcel = current ? store.get(current) : null;
    if (!parcel) return;
    paintState("loading", note);
    let feed: ParcelFeed | typeof STALE;
    try {
      feed = await only((deps.feed ?? loadParcelFeed)(parcel));
    } catch {
      if (current === parcel.id) paintState("error"); // loadParcelFeed never throws, an injected feed might
      return;
    }
    if (feed === STALE || current !== parcel.id) return;
    cached = feed;
    date.textContent = longDate(feed.today);
    if (!feed.forecast) { paintState("error"); return; }
    rerender();
  }

  // ---- header line and switcher
  const where = (p: SavedParcel) => (p.polygon ? `${polygonAreaHa(p.polygon).toFixed(1).replace(".", ",")} ha` : "tačka na karti");
  const headLine = (p: SavedParcel) =>
    p.name ? `${p.name} · ${cropLabel(p.cropId).toLowerCase()}, ${muniName(p.slug)}${p.polygon ? ` · ${where(p)}` : ""}` : `${cropLabel(p.cropId)}, ${muniName(p.slug)} · ${where(p)}`;

  const note = h("p", { class: "mp-fine", attrs: { "aria-live": "polite" } });
  const file = h("input", { attrs: { type: "file", accept: ".json,application/json", hidden: "" } });
  const IMPORT_ERRORS = {
    format: "Datoteka nije ispravan JSON.",
    schema: "Datoteka nije izvoz GeoSavjet parcela.",
    size: "Datoteka je prevelika ili bi bilo više od 50 parcela.",
    storage: STORAGE_BLOCKED_MP,
  } as const;
  file.addEventListener("change", async () => {
    const f = file.files?.[0];
    file.value = "";
    if (!f) return;
    // importJson caps the text at 1 MB; a far bigger file is refused before it is read into memory
    const r = f.size > 4_000_000 ? { error: "size" as const } : store.importJson(await f.text());
    paintSwitcher("error" in r ? IMPORT_ERRORS[r.error] : `Uvezeno: ${r.added} novih, ${r.updated} ažuriranih.`);
  });

  function forget(id: string) {
    if (!store.remove(id)) { paintSwitcher(STORAGE_BLOCKED_MP); return; }
    deps.onChange?.();
    if (id !== current) { paintSwitcher(); return; }
    const next = store.list().find(known);
    if (next) { setSwitcher(false); open(next.id); deps.onChange?.(); return; }
    close();
    deps.go("kultura");
  }

  function paintSwitcher(message = "") {
    const rows = store.list().map((p) => {
      const ok = known(p);
      const isOpen = p.id === current;
      const label = `${p.name ? `${p.name} · ` : ""}${cropLabel(p.cropId).toLowerCase()}, ${muniName(p.slug)} · tačka na karti${isOpen ? " (otvorena)" : ""}${ok ? "" : " · kultura ili opština više ne postoji"}`;
      const pick = h("button", { class: "mp-row-pick", attrs: { type: "button" }, text: label });
      if (!ok) pick.disabled = true;
      if (isOpen) pick.setAttribute("aria-current", "true");
      pick.addEventListener("click", () => { if (!isOpen) { setSwitcher(false); open(p.id); } });
      const drop = h("button", { class: "mp-link", attrs: { type: "button" }, text: "Zaboravi" });
      let armed = 0;
      drop.addEventListener("click", () => {
        if (armed) { clearTimeout(armed); forget(p.id); return; }
        drop.textContent = "Sigurno? Zaboravi";
        armed = window.setTimeout(() => { armed = 0; drop.textContent = "Zaboravi"; }, 4000);
      });
      return h("li", { class: "mp-row" + (ok ? "" : " off") }, pick, drop);
    });
    const add = h("button", { class: "mp-link", attrs: { type: "button" }, text: "+ Dodaj parcelu" });
    add.addEventListener("click", () => { setSwitcher(false); deps.go("kultura"); });
    const exp = h("button", { class: "mp-link", attrs: { type: "button" }, text: "Preuzmi sve (JSON)" });
    exp.addEventListener("click", () => {
      const url = URL.createObjectURL(new Blob([store.exportJson()], { type: "application/json" }));
      const a = h("a", { attrs: { href: url, download: `geosavjet-parcele-${todayInPodgorica()}.json` } });
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
    const imp = h("button", { class: "mp-link", attrs: { type: "button" }, text: "Uvezi" });
    imp.addEventListener("click", () => file.click());
    note.textContent = message;
    panel.replaceChildren(
      h("h3", { class: "mp-sub", attrs: { id: "mp-parcele-h", tabindex: "-1" }, text: "Vaše parcele" }),
      h("ul", { class: "mp-rows" }, ...rows),
      h("p", { class: "mp-acts2" }, add, exp, imp), file, note,
      h("p", { class: "mp-fine", text: "Parcele i zalivanja čuvaju se samo u ovom pregledaču." }),
    );
  }

  function setSwitcher(on: boolean) {
    const was = !panel.hidden;
    if (on) paintSwitcher();
    panel.hidden = !on;
    switchBtn.setAttribute("aria-expanded", String(on));
    if (on && !was) panel.querySelector<HTMLElement>("#mp-parcele-h")?.focus({ preventScroll: true });
    if (!on && was) switchBtn.focus({ preventScroll: true });
  }
  switchBtn.addEventListener("click", () => setSwitcher(switchBtn.getAttribute("aria-expanded") !== "true"));
  root.addEventListener("keydown", (e) => { if (e.key === "Escape" && !panel.hidden) setSwitcher(false); });

  function open(id: string) {
    const parcel = store.get(id);
    root.hidden = false;
    deps.go("parcela");
    stopReveal ??= watchReveal(root);
    stopNav ??= bindStepNav(nav, [...hosts, sezona], shell);
    const ok = !!parcel && store.setActive(id);
    blocked.hidden = ok;
    blocked.textContent = parcel ? STORAGE_BLOCKED_MP : GONE;
    skyRO.observe(root); // close() disconnects it; observing twice is a no-op
    root.querySelectorAll<HTMLElement>(".mp-step").forEach((step) => { step.hidden = !ok; });
    if (!ok || !parcel) { current = null; line.textContent = ""; date.textContent = ""; return; }
    disposeDiary(dnevnik);
    disposeToday(granica); disposeToday(hosts[0]); disposeWeek(); // also on a reopen: the loading state detaches the live map and radar panel
    current = id;
    cached = null;
    editing = false;
    line.textContent = headLine(parcel);
    date.textContent = longDate(todayInPodgorica());
    if (!panel.hidden) paintSwitcher();
    renderDiaryStep(parcel);
    requestAnimationFrame(drawSky);
    startStatus(parcel); // paints the strip and Sezona before the forecast
    void load();
  }

  function close() {
    editing = false;
    current = null; // a feed still on its way is dropped by load()
    cached = null;
    stopStatus();
    disposeToday(granica); disposeToday(hosts[0]);
    disposeWeek();
    disposeDiary(dnevnik);
    setSwitcher(false);
    skyRO.disconnect(); clearTimeout(skyTimer);
    stopReveal?.(); stopNav?.();
    stopReveal = stopNav = null;
    root.hidden = true;
  }

  return { open: (id: string) => { open(id); deps.onChange?.(); }, close: () => { close(); deps.onChange?.(); } };
}
