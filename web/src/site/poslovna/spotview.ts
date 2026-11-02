// DOM for the "Izabrano mjesto" panel. Pure rendering of a SpotResult: no map, no fetch. Every number carries its label.
import type { BusinessType } from "../../analysis/location";
import { SPOT_RADII, type SpotRadius, type SpotResult } from "../../analysis/spot";
import { LAYER_LABEL, SPOT, beatsText, competitorsText, distText, gapText, numText, percentText } from "../../explain/location-tool";

export type Label = "stvarni podaci" | "procjena" | "demo";

export interface RouteView {
  costing: "pedestrian" | "auto";
  state: "idle" | "loading" | "ok" | "fail";
  /** straight-line nearest competitor reached by road: name, minutes and km along the route */
  nearest?: { name: string | null; minutes: number; km: number } | null;
  /** how many places lie inside the middle isochrone */
  inside?: { minutes: number; competitors: number; schools: number; transit: number };
  source: string;
  reason?: string;
}

export interface SpotView {
  title: string;
  muniName: string;
  result: SpotResult;
  type: BusinessType;
  /** the three best places, to compare against, as letter and score */
  places: Array<{ letter: string; score: number }>;
  rank: number | null;
  confidence: string | null;
  cannotSee: string[];
  /** points and roads are loaded */
  extras: boolean;
  /** where the place counts come from, and a calm note when the live service failed */
  countsSource: string;
  liveNote: string | null;
  route: RouteView;
}

export interface SpotHandlers {
  onRadius(r: SpotRadius): void;
  onClear(): void;
  onZoom(): void;
  onRoute(costing: "pedestrian" | "auto"): void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
export const chip = (label: Label): HTMLSpanElement => el("span", `chip ${label === "stvarni podaci" ? "real" : label === "procjena" ? "est" : "demo"}`, label);

function row(label: string, value: string, note: string, tag: Label): HTMLElement {
  const r = el("div", "pl-fact");
  const head = el("div", "pl-fh");
  head.append(el("span", "pl-fl", label), el("b", "pl-fv", value));
  const foot = el("div", "pl-ff");
  foot.append(el("span", "mono dim", note), chip(tag));
  r.append(head, foot);
  return r;
}

function bar(label: string, f: number, note: string, cls = ""): HTMLElement {
  const r = el("div", `pl-bar2 ${cls}`.trim());
  const l = el("div", "pl-bl");
  l.append(el("span", "", label), el("span", "mono", note));
  const track = el("div", "pl-track");
  const fill = el("i");
  fill.style.transform = "scaleX(0)";
  fill.dataset.t = `scaleX(${Math.max(0.02, Math.min(1, f))})`;
  track.append(fill);
  r.append(l, track);
  return r;
}

const COSTING_TEXT = { pedestrian: "pješice", auto: "automobilom" } as const;

function renderRoute(rt: RouteView, h: SpotHandlers): HTMLElement {
  const box = el("div", "pl-route");
  box.append(el("h4", "", "Po putu, ne vazdušnom linijom"));
  const seg = el("div", "pl-seg");
  seg.setAttribute("role", "radiogroup");
  seg.setAttribute("aria-label", "Način kretanja");
  for (const c of ["pedestrian", "auto"] as const) {
    const b = el("button", "pl-rad", c === "pedestrian" ? "Pješice" : "Automobilom");
    b.type = "button";
    b.setAttribute("role", "radio");
    b.setAttribute("aria-checked", String(rt.costing === c));
    b.addEventListener("click", () => h.onRoute(c));
    seg.append(b);
  }
  box.append(seg);
  if (rt.state === "idle") {
    box.append(el("p", "pl-hint", "Izaberite način kretanja da vidite izohrone na karti i stvarno vrijeme do najbližeg konkurenta."));
  } else if (rt.state === "loading") {
    box.append(el("p", "pl-hint", "Računam put..."));
  } else if (rt.state === "fail") {
    box.append(el("p", "pl-hint", `Put se nije izračunao, ${rt.reason ?? "servis nije dostupan"}. Vazdušna udaljenost iznad i dalje važi.`));
  } else {
    const t = COSTING_TEXT[rt.costing];
    if (rt.nearest) {
      const r = row("Najbliži konkurent", `${numText(Math.max(1, Math.round(rt.nearest.minutes)), 0)} min ${t}`, `${numText(rt.nearest.km, 1)} km po putu${rt.nearest.name ? `, ${rt.nearest.name}` : ""}`, "stvarni podaci");
      box.append(r);
    }
    if (rt.inside) {
      const i = rt.inside;
      box.append(row(`U krugu od ${i.minutes} min ${t}`, competitorsText(i.competitors), `škola i vrtića ${i.schools}, stajališta ${i.transit}`, "stvarni podaci"));
    }
    box.append(el("p", "pl-src mono dim", `Izvor: ${rt.source}. Izohrone su nacrtane na karti.`));
  }
  return box;
}

export function renderSpot(box: HTMLElement, v: SpotView, h: SpotHandlers): void {
  box.replaceChildren();
  box.classList.add("spot");
  const r = v.result;

  const head = el("div", "pl-sph");
  const titles = el("div", "pl-spt");
  titles.append(el("h3", "", v.title), el("span", "mono dim", v.muniName || "izvan učitanih podataka"));
  const seg = el("div", "pl-seg", "");
  seg.setAttribute("role", "radiogroup");
  seg.setAttribute("aria-label", "Poluprečnik kruga");
  for (const rad of SPOT_RADII) {
    const b = el("button", "pl-rad", `${rad} m`);
    b.type = "button";
    b.setAttribute("role", "radio");
    b.setAttribute("aria-checked", String(rad === r.radius));
    b.addEventListener("click", () => h.onRadius(rad));
    seg.append(b);
  }
  head.append(titles, seg);
  box.append(head);

  // score and the comparison with the top three
  const sc = el("div", "pl-scorebox");
  if (r.score !== null) {
    const big = el("div", "pl-big");
    big.append(el("b", "", String(r.score)), el("small", "", "/100"));
    const side = el("div", "pl-sside");
    side.append(chip("procjena"));
    if (r.beats !== null) side.append(el("span", "", beatsText(r.beats)));
    const best = v.places[0];
    if (best && v.rank !== 1) side.append(el("span", "dim", gapText(best.letter, best.score, r.score)));
    sc.append(big, side);
  } else {
    sc.append(el("p", "pl-hint", SPOT.noScore));
  }
  box.append(sc);

  if (r.score !== null && v.places.length) {
    const cmp = el("div", "pl-cmp");
    const items = [...v.places.map((p) => ({ k: `Mjesto ${p.letter}`, s: p.score, me: v.rank !== null && p.letter === String.fromCharCode(64 + v.rank) })), ...(v.rank === null ? [{ k: "Ova tačka", s: r.score, me: true }] : [])];
    for (const it of items) cmp.append(bar(it.k, it.s / 100, String(it.s), it.me ? "me" : ""));
    box.append(cmp);
  }

  // the counts inside the circle
  const facts = el("div", "pl-facts");
  const ppl = r.people;
  facts.append(row("Stanovnici u krugu", ppl === null ? "nema podataka" : `oko ${numText(Math.round(ppl / 10) * 10, 0)}`, ppl === null ? "izvan učitanih ćelija" : "WorldPop po šestouglovima", "procjena"));
  if (!v.extras) {
    facts.append(el("p", "pl-hint", SPOT.noPoints));
  } else {
    const comp = r.competitors;
    const compRow = row(`Konkurenti, ${v.type.label.toLowerCase()}`, competitorsText(comp.count), `${distText(comp.nearestM)}, vazdušna udaljenost`, "stvarni podaci");
    if (comp.names.length) compRow.append(el("span", "pl-names", comp.names.join(", ")));
    if (comp.byCategory.length > 1) compRow.append(el("span", "pl-names", comp.byCategory.map((c) => `${LAYER_LABEL[c.category] ?? c.category}: ${c.count}`).join(", ")));
    facts.append(compRow);
    facts.append(row(LAYER_LABEL.school, numText(r.schools.count, 0), distText(r.schools.nearestM), "stvarni podaci"));
    facts.append(row(LAYER_LABEL.transit, numText(r.transit.count, 0), distText(r.transit.nearestM), "stvarni podaci"));
    facts.append(row("Glavni putevi", r.roads.km > 0 ? `${numText(r.roads.km, 1)} km` : "nema", r.roads.nearestM === null ? "nijedan u blizini" : `najbliži ${numText(r.roads.nearestM, 0)} m`, "stvarni podaci"));
  }
  if (v.extras) facts.append(el("p", "pl-src mono dim", `Brojevi mjesta: ${v.countsSource}`));
  if (v.liveNote) facts.append(el("p", "pl-hint", v.liveNote));
  box.append(facts);
  box.append(renderRoute(v.route, h));

  if (r.demand !== null && r.competition !== null) {
    const bars = el("div", "pl-bars");
    bars.append(bar("Potražnja", r.demand, percentText(r.demand)), bar("Konkurencija", r.competition, percentText(r.competition), "alt"));
    box.append(bars, el("p", "pl-hint", SPOT.scoreNote));
  }

  if (v.confidence) box.append(el("h4", "", "Koliko smo sigurni"), el("p", "pl-conf", v.confidence));
  if (v.cannotSee.length) {
    const d = el("details", "pl-cs");
    d.append(el("summary", "", "Šta podaci ne vide"));
    const ul = el("ul");
    for (const t of v.cannotSee) ul.append(el("li", "", t));
    d.append(ul);
    box.append(d);
  }
  const actions = el("div", "pl-acts");
  const zoom = el("button", "btn ghost", "Približi na mapi");
  zoom.type = "button";
  zoom.addEventListener("click", h.onZoom);
  const clear = el("button", "pl-x", "Ukloni oznaku");
  clear.type = "button";
  clear.addEventListener("click", h.onClear);
  actions.append(zoom, clear);
  box.append(actions, el("p", "pl-hint", `${SPOT.radiusNote} Odluku o lokaciji donosi čovjek. Težine su privremene, čeka potvrdu stručnjaka.`));

  // bars grow from zero (transform only), a few ms apart
  requestAnimationFrame(() => requestAnimationFrame(() => box.querySelectorAll<HTMLElement>(".pl-track i").forEach((i, n) => { i.style.transitionDelay = `${Math.min(n, 8) * 30}ms`; i.style.transform = i.dataset.t ?? "none"; })));
}
