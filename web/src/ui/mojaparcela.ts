// "Moja parcela": one saved parcel's day, week and season over a still star sky. This file renders the shell (header,
// step nav, parcel switcher, loading and error states); the Danas and week steps render into #mp-danas and #mp-7dana.
// Nothing here touches the DOM at import time, so node tests can import latestOnly.
import type { Shell } from "../site/shell";
import { parcelStore, type SavedParcel } from "../data/parcels";
import { parcelDay, type ParcelDay } from "../analysis/parcelday";
import { loadParcelFeed, todayInPodgorica, type ParcelFeed } from "../map/parcel-feed";
import { ADVISOR_NOTE } from "../explain/warnings";
import { drawStars } from "./mp-stars";
import { disposeToday, renderToday } from "./mp-today";
import { renderWeek } from "./mp-week";
import { h } from "./dom";
import "./mojaparcela.css";

export const STALE: unique symbol = Symbol("stale");

/** Only the newest call resolves to its value; an older one that settles later resolves to STALE. */
export function latestOnly<T>(): (p: Promise<T>) => Promise<T | typeof STALE> {
  let seq = 0;
  return async (p) => {
    const mine = ++seq;
    const v = await p;
    return mine === seq ? v : STALE;
  };
}

export interface MojaParcelaDeps {
  store: ReturnType<typeof parcelStore>;
  cropLabel(id: string): string;
  muniName(slug: string): string;
  known(p: SavedParcel): boolean;
  shell: Shell;
  go(id: "parcela" | "kultura"): void;
  feed?: typeof loadParcelFeed;
}

export interface StepContext { parcel: SavedParcel; day: ParcelDay; feed: ParcelFeed; store: MojaParcelaDeps["store"]; rerender(): void }

const BLOCKED = "Ovaj pregledač ne dozvoljava pamćenje (privatni prozor ili blokirani podaci), pa Moja parcela ne može raditi ovdje.";
const LOADING = "Učitavamo prognozu za vašu parcelu...";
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
  const links = Array.from(root.querySelectorAll<HTMLAnchorElement>(".mp-nav a"));
  const nav = q(".mp-nav");
  const only = latestOnly<ParcelFeed>();
  let current: string | null = null;
  let cached: ParcelFeed | null = null;
  let disposeWeek = () => {}; // removes the radar map and stops its poller

  q("#mp-foot").append(`${ADVISOR_NOTE} `,
    h("a", { text: "Weather data by Open-Meteo.com", attrs: { href: "https://open-meteo.com/", target: "_blank", rel: "noopener" } }), " (",
    h("a", { text: "CC BY 4.0", attrs: { href: "https://creativecommons.org/licenses/by/4.0/", target: "_blank", rel: "noopener" } }), "), ECMWF IFS ensemble.");

  // ---- stars: drawn on open, redrawn when the width changes or the height moves more than 5 % (a stretched sky looks worse)
  let skyTimer = 0, skyW = 0, skyH = 0;
  const drawSky = () => { const r = root.getBoundingClientRect(); skyW = r.width; skyH = r.height; drawStars(sky); };
  new ResizeObserver(() => {
    const { width, height } = root.getBoundingClientRect();
    if (root.hidden || (width === skyW && Math.abs(height - skyH) <= skyH * 0.05)) return;
    clearTimeout(skyTimer);
    skyTimer = window.setTimeout(drawSky, 200);
  }).observe(root);

  // ---- step nav: smooth scroll under the band and the sticky nav, active link follows the scroll
  const band = () => parseFloat(getComputedStyle(root).getPropertyValue("--band-h")) || 90;
  const offset = () => -(nav.getBoundingClientRect().height + band() + 16);
  links.forEach((a) => a.addEventListener("click", (e) => {
    const el = root.querySelector<HTMLElement>(a.getAttribute("href")!);
    if (!el) return;
    e.preventDefault();
    if (shell.lenis) shell.lenis.scrollTo(el, { offset: offset(), duration: 1.2 });
    else window.scrollTo({ top: el.getBoundingClientRect().top + scrollY + offset(), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }));
  const markActive = () => {
    const edge = -offset() + 40;
    let on = 0;
    links.forEach((a, i) => { const el = root.querySelector(a.getAttribute("href")!); if (el && el.getBoundingClientRect().top <= edge) on = i; });
    links.forEach((a, i) => (i === on ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current")));
    nav.classList.toggle("stuck", nav.getBoundingClientRect().top <= band() + 1); // backing only while it covers the steps
  };

  // ---- step hosts
  const heading = (i: number) => h("h3", { class: "mp-h", attrs: { id: `h-${STEPS[i][0]}` }, text: STEPS[i][1] });
  function paintState(kind: "loading" | "error") {
    hosts.forEach((host, i) => {
      const body = h("div", { class: "mp-glass mp-state" }, heading(i), h("p", { class: "mp-fine", text: kind === "loading" ? LOADING : NO_FORECAST }));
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

  /** Danas and week from the cached feed and the stored irrigations, no new fetch. */
  function rerender() {
    const parcel = current ? store.get(current) : null;
    if (!parcel || !cached) return;
    const day = parcelDay(cached, parcel.cropId, parcel.irrigations ?? []);
    if (!day) { paintState("error"); return; }
    renderToday(hosts[0], { parcel, day, feed: cached, store, rerender });
    disposeWeek = renderWeek(hosts[1], { parcel, day, feed: cached, store, rerender });
  }

  async function load() {
    const parcel = current ? store.get(current) : null;
    if (!parcel) return;
    paintState("loading");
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
  const headLine = (p: SavedParcel) =>
    p.name ? `${p.name} · ${cropLabel(p.cropId).toLowerCase()}, ${muniName(p.slug)}` : `${cropLabel(p.cropId)}, ${muniName(p.slug)} · tačka na karti`;

  const note = h("p", { class: "mp-fine", attrs: { "aria-live": "polite" } });
  const file = h("input", { attrs: { type: "file", accept: ".json,application/json", hidden: "" } });
  const IMPORT_ERRORS = {
    format: "Datoteka nije ispravan JSON.",
    schema: "Datoteka nije izvoz GeoSavjet parcela.",
    size: "Datoteka je prevelika ili bi bilo više od 50 parcela.",
    storage: BLOCKED,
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
    if (!store.remove(id)) { paintSwitcher(BLOCKED); return; }
    if (id !== current) { paintSwitcher(); return; }
    const next = store.list().find(known);
    if (next) { setSwitcher(false); open(next.id); return; }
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
    addEventListener("scroll", markActive, { passive: true });
    markActive();
    const ok = !!parcel && store.setActive(id);
    blocked.hidden = ok;
    root.querySelectorAll<HTMLElement>(".mp-step").forEach((step) => { step.hidden = !ok; });
    if (!ok || !parcel) { current = null; line.textContent = ""; date.textContent = ""; return; }
    if (id !== current) { disposeToday(hosts[0]); disposeWeek(); }
    current = id;
    cached = null;
    line.textContent = headLine(parcel);
    date.textContent = longDate(todayInPodgorica());
    if (!panel.hidden) paintSwitcher();
    requestAnimationFrame(drawSky);
    void load();
  }

  function close() {
    current = null; // a feed still on its way is dropped by load()
    cached = null;
    disposeToday(hosts[0]);
    disposeWeek();
    setSwitcher(false);
    removeEventListener("scroll", markActive);
    root.hidden = true;
  }

  return { open, close };
}
