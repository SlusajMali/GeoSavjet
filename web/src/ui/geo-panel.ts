// GEO Savjetnik panel (design/geo-savjetnik.md): round GEO icon bottom left, glass panel that answers only from sourced documents.
// If the backend does not answer, the panel says so and keeps a few template answers that work locally.
import { GEO_ANSWERING, GEO_DOWN, GEO_TOPICS, GEO_WAKING, GeoUnavailable, type GeoClient, type GeoContext, type GeoTopic } from "../agent/geo";
import { LOCAL_NOTE, LOCAL_QUESTIONS } from "../explain/geo-local";
import { geoSvg } from "../site/geo";
import { EASE_OUT, h, prefersReducedMotion } from "./dom";

const ONLINE_SUGGESTIONS = ["Šta znači pouzdanost?", "Zašto je ocjena ovakva?", "Šta satelit ne vidi?"];
const SCOPE_NOTE = "Odgovara samo iz priloženih dokumenata. Nije savjet agronoma.";

export function initGeoPanel(client: GeoClient, getContext: () => GeoContext | undefined) {
  const iconSvg = geoSvg("sec-agri").replace(' role="button" tabindex="0"', ' aria-hidden="true"');
  const fab = h("button", { class: "geo-fab", attrs: { type: "button", "aria-label": "Otvori GEO Savjetnik", "aria-expanded": "false", hidden: "" } });
  fab.innerHTML = iconSvg;

  const log = h("div", { class: "gp-log", attrs: { "aria-live": "polite" } });
  const sug = h("div", { class: "gp-sug" });
  const banner = h("p", { class: "gp-off mono", attrs: { hidden: "", role: "status" }, text: GEO_WAKING });
  const input = h("input", { attrs: { type: "text", maxlength: "500", placeholder: "Pitajte o ovoj pretrazi", "aria-label": "Vaše pitanje", autocomplete: "off" } });
  const send = h("button", { class: "btn", text: "Pošalji", attrs: { type: "submit" } });
  const form = h("form", { class: "gp-form" }, input, send);
  const close = h("button", { class: "x", text: "Zatvori", attrs: { type: "button" } });
  const tabs = h("div", { class: "gp-tabs", attrs: { role: "group", "aria-label": "Tema pitanja" } });
  const iconBox = h("span", { class: "gp-ico" });
  iconBox.innerHTML = iconSvg;
  const panel = h("section", { class: "gp glass", attrs: { role: "dialog", "aria-label": "GEO Savjetnik", hidden: "" } },
    h("header", {}, iconBox, h("h3", { text: "GEO Savjetnik" }), close),
    h("p", { class: "gp-note mono", text: SCOPE_NOTE }),
    tabs, banner, log, sug, form);
  document.body.append(fab, panel);

  let topic: GeoTopic = "pretraga";
  let offline = false;
  let checked = 0;
  let busy = false;

  GEO_TOPICS.forEach((t) => {
    const b = h("button", { text: t.label, attrs: { type: "button", "aria-pressed": String(t.id === topic) } });
    b.addEventListener("click", () => {
      topic = t.id;
      tabs.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    });
    tabs.append(b);
  });

  const say = (cls: string, ...children: (Node | string)[]) => {
    const m = h("div", { class: `gm ${cls}` }, ...children);
    log.append(m);
    log.scrollTop = log.scrollHeight;
    return m;
  };

  function renderSuggestions() {
    sug.replaceChildren();
    const items: { q: string; local?: string }[] = offline ? LOCAL_QUESTIONS.map((l) => ({ q: l.question, local: l.answer })) : ONLINE_SUGGESTIONS.map((q) => ({ q }));
    for (const it of items) {
      const b = h("button", { text: it.q, attrs: { type: "button" } });
      b.addEventListener("click", () => void ask(it.q, it.local));
      sug.append(b);
    }
  }

  function setState(st: "ready" | "waking" | "down") {
    offline = st === "down";
    banner.hidden = st === "ready";
    banner.textContent = st === "waking" ? GEO_WAKING : GEO_DOWN;
    const off = st !== "ready";
    input.disabled = off;
    send.toggleAttribute("disabled", off);
    input.placeholder = st === "waking" ? "GEO se budi, trenutak" : off ? "Samo ponuđena pitanja" : "Pitajte o ovoj pretrazi";
    renderSuggestions();
  }
  const setOffline = (on: boolean) => setState(on ? "down" : "ready");

  /** probe up to 4 times (about 8 s each) while the banner says "GEO se budi", then give up honestly */
  async function wake() {
    setState("waking");
    for (let i = 0; i < 4; i++) {
      const st = await client.probe();
      if (st !== "waking") { setState(st); return; }
      await new Promise((r) => setTimeout(r, 1500));
    }
    setState("down");
  }

  async function ask(question: string, local?: string) {
    if (busy || !question.trim()) return;
    busy = true;
    say("me", question);
    input.value = "";
    if (local !== undefined) {
      say("geo", local, h("small", { class: "mono", text: LOCAL_NOTE }));
      busy = false;
      return;
    }
    const wait = say("geo thinking", GEO_ANSWERING + "...");
    try {
      const a = await client.ask(question, topic, getContext());
      wait.remove();
      const body: (Node | string)[] = [a.answer];
      if (a.note) body.push(h("small", { class: "mono", text: a.note }));
      if (a.sources.length) {
        body.push(h("small", { class: "mono" }, "(izvor: ", ...a.sources.flatMap((s, i) => [
          i ? ", " : "", s.url ? h("a", { text: s.title, attrs: { href: s.url, target: "_blank", rel: "noopener" } }) : s.title,
        ]), ")"));
      }
      say(a.refused ? "geo refused" : "geo", ...body);
    } catch (e) {
      wait.remove();
      if (e instanceof GeoUnavailable) {
        say("geo refused", GEO_DOWN);
        setOffline(true);
      } else throw e;
    } finally {
      busy = false;
    }
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    void ask(input.value);
  });

  async function open() {
    panel.hidden = false;
    fab.setAttribute("aria-expanded", "true");
    if (!prefersReducedMotion()) {
      const phone = matchMedia("(max-width: 900px)").matches;
      panel.animate(phone ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: "scale(.9)" }, { opacity: 1, transform: "scale(1)" }], { duration: phone ? 160 : 180, easing: EASE_OUT });
    }
    if (!log.childElementCount) say("geo", "Pitajte me o ovoj pretrazi: ocjena, faktori, pouzdanost ili šta satelit ne vidi.");
    renderSuggestions();
    if (Date.now() - checked > 30_000) {
      checked = Date.now();
      void wake();
    }
    (offline || input.disabled ? close : input).focus({ preventScroll: true });
  }

  function closePanel() {
    if (panel.hidden) return;
    panel.hidden = true;
    fab.setAttribute("aria-expanded", "false");
    fab.focus({ preventScroll: true });
  }

  fab.addEventListener("click", () => (panel.hidden ? void open() : closePanel()));
  close.addEventListener("click", closePanel);
  addEventListener("keydown", (e) => { if (e.key === "Escape" && !panel.hidden) closePanel(); });

  return {
    /** the icon is only shown while the result screen is on */
    showIcon(on: boolean) { fab.hidden = !on; if (!on) closePanel(); },
    open,
    isOpen: () => !panel.hidden,
  };
}
