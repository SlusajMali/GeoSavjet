// DOM for the "Izabrano mjesto" panel. Pure rendering of a SpotResult and its explanation: no map, no fetch. Every number carries its label.
import type { BusinessType, ComponentShare } from "../../analysis/location";
import { SPOT_RADII, type SpotRadius, type SpotResult } from "../../analysis/spot";
import type { PlaceExplanation } from "../../explain/location";
import { LAYER_LABEL, SPOT, VERDICT_TEXT, beatsText, competitorsText, gapText, nearText, numText, valueText } from "../../explain/location-tool";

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
  /** the template explanation of the cell under the click (null when the cell was not scored or is excluded) */
  explanation: PlaceExplanation | null;
  /** demand sources with their weights, for the small chart (huff and reach types) */
  components: ComponentShare[];
  /** Montenegrin median of the type (50 points) */
  benchmark: number;
  /** "Isključeno: ..." when a hard rule removes the cell */
  excludedText: string;
  /** a type-specific note that must be shown (the pharmacy distance rule) */
  note: string | null;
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

/** One horizontal bar: label left, value right, a thin track under them. `tick` (0..1) draws a reference mark. */
function bar(label: string, f: number, note: string, cls = "", tick: number | null = null, title = ""): HTMLElement {
  const r = el("div", `pl-bar2 ${cls}`.trim());
  if (title) r.title = title;
  const l = el("div", "pl-bl");
  l.append(el("span", "", label), el("span", "mono", note));
  const track = el("div", "pl-track");
  const fill = el("i");
  fill.style.transform = "scaleX(0)";
  fill.dataset.t = `scaleX(${Math.max(0.02, Math.min(1, f))})`;
  track.append(fill);
  if (tick !== null) {
    const t = el("s", "pl-tick");
    t.style.left = `${Math.min(100, Math.max(0, tick * 100))}%`;
    t.setAttribute("aria-hidden", "true");
    track.append(t);
  }
  r.append(l, track);
  return r;
}

const COSTING_TEXT = { pedestrian: "pješice", auto: "automobilom" } as const;

function renderRoute(rt: RouteView, h: SpotHandlers): HTMLElement {
  const box = el("div", "pl-route");
  box.append(el("h3", "", "Po putu, ne vazdušnom linijom"));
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
    box.append(el("p", "pl-hint", "Izaberite način kretanja da vidite izohrone na karti i stvarno vrijeme do najbližeg konkurenta. Ovo samo potvrđuje izabrano mjesto, ocjena se ne mijenja."));
  } else if (rt.state === "loading") {
    box.append(el("p", "pl-hint", "Računam put..."));
  } else if (rt.state === "fail") {
    box.append(el("p", "pl-hint", `Put se nije izračunao, ${rt.reason ?? "servis nije dostupan"}. Rezultat iznad i dalje važi.`));
  } else {
    const t = COSTING_TEXT[rt.costing];
    if (rt.nearest) box.append(row("Najbliži konkurent", `${numText(Math.max(1, Math.round(rt.nearest.minutes)), 0)} min ${t}`, `${numText(rt.nearest.km, 1)} km po putu${rt.nearest.name ? `, ${rt.nearest.name}` : ""}`, "stvarni podaci"));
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
  seg.setAttribute("aria-label", "Poluprečnik kruga za brojanje mjesta");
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

  // score, verdict and the comparison with the top three
  const sc = el("div", "pl-scorebox");
  if (r.score === null) {
    sc.append(el("p", "pl-hint", SPOT.noScore));
  } else if (r.excluded.length) {
    sc.append(el("p", "pl-excl", v.excludedText));
  } else {
    const big = el("div", "pl-big");
    big.append(el("b", "", String(r.score)), el("small", "", "/100"));
    const side = el("div", "pl-sside");
    const ratio = r.ratio ?? 0;
    side.append(el("span", "", `Izračunato: ${valueText(v.type.model, r.value ?? 0)}, ${VERDICT_TEXT[ratio >= 1.15 ? "iznad" : ratio >= 0.85 ? "oko" : "ispod"]}`), chip("procjena"));
    // a cell cannot beat itself, so the share is capped at 99 % (rounding 0,996 up would say "bolje od 100 %")
    if (r.beats !== null) side.append(el("span", "dim", beatsText(Math.min(r.beats, 0.99))));
    const best = v.places[0];
    if (best && v.rank !== 1) side.append(el("span", "dim", gapText(best.letter, best.score, r.score)));
    sc.append(big, side);
  }
  box.append(sc);

  if (r.score !== null && !r.excluded.length && v.benchmark > 0) {
    // bullet bar: this cell's number against the Montenegrin median (the tick at the middle = 50 points)
    const cmp = el("div", "pl-cmp");
    const val = r.value ?? 0;
    cmp.append(bar("Ovo mjesto prema prosjeku u Crnoj Gori", val / (2 * v.benchmark), `${numText(Math.round(r.ratio! * 100), 0)} % medijane`, "me", 0.5,
      `Izmjereno ${numText(Math.round(val), 0)}, medijana postojećih ${numText(Math.round(v.benchmark), 0)}. Oznaka na sredini je medijana.`));
    for (const p of v.places) cmp.append(bar(`Mjesto ${p.letter}`, p.score / 100, `${p.score}/100`));
    box.append(cmp);
  }

  if (v.explanation) {
    const ex = v.explanation;
    box.append(el("p", "pl-lead2", ex.lead));
    const facts = el("div", "pl-facts");
    for (const l of ex.lines) {
      const f = el("div", "pl-fact pl-line");
      const t = el("span", "", l.text);
      const foot = el("div", "pl-ff");
      foot.append(chip(l.label));
      f.append(t, foot);
      facts.append(f);
    }
    box.append(facts);
  }

  // where the demand comes from: one bar per source, length = weight
  const comps = v.components.filter((c) => c.weight > 0);
  if (comps.length > 1) {
    const wrap = el("div", "pl-shares");
    wrap.append(el("h3", "", "Odakle dolaze kupci, po težini"));
    for (const c of [...comps].sort((a, b) => b.weight - a.weight)) {
      wrap.append(bar(c.label, c.weight, `${Math.round(c.weight * 100)} %`, "", null, `${c.label}: ${Math.round(c.weight * 100)} % potražnje (AHP), ${c.data}`));
    }
    wrap.append(el("p", "pl-src mono dim", "Težine iz AHP poređenja u parovima, provjerena dosljednost (CR ispod 0,10)."));
    box.append(wrap);
  }

  // counts inside the chosen circle
  const facts = el("div", "pl-facts");
  const ppl = r.people;
  facts.append(row(`Stanovnici u krugu od ${r.radius} m`, ppl === null ? "nema podataka" : `oko ${numText(Math.round(ppl / 10) * 10, 0)}`, ppl === null ? "izvan učitanih ćelija" : "popis 2023, raspoređen po zgradama", "procjena"));
  if (!v.extras) {
    facts.append(el("p", "pl-hint", SPOT.noPoints));
  } else {
    const comp = r.competitors;
    const compRow = row(`Konkurenti u krugu od ${r.radius} m`, competitorsText(comp.count), `${nearText(comp.nearestM)}, vazdušna udaljenost`, "stvarni podaci");
    if (comp.names.length) compRow.append(el("span", "pl-names", comp.names.join(", ")));
    if (comp.byCategory.length > 1) compRow.append(el("span", "pl-names", comp.byCategory.map((c) => `${LAYER_LABEL[c.category] ?? c.category}: ${c.count}`).join(", ")));
    facts.append(compRow);
    facts.append(row(LAYER_LABEL.school, numText(r.schools.count, 0), nearText(r.schools.nearestM), "stvarni podaci"));
    facts.append(row(LAYER_LABEL.transit, numText(r.transit.count, 0), nearText(r.transit.nearestM), "stvarni podaci"));
    facts.append(row("Glavni putevi", r.roads.km > 0 ? `${numText(r.roads.km, 1)} km` : "nema", r.roads.nearestM === null ? "nijedan u blizini" : `najbliži ${numText(r.roads.nearestM, 0)} m`, "stvarni podaci"));
  }
  if (v.extras) facts.append(el("p", "pl-src mono dim", `Brojevi mjesta: ${v.countsSource}`));
  if (v.liveNote) facts.append(el("p", "pl-hint", v.liveNote));
  box.append(facts);
  box.append(renderRoute(v.route, h));

  if (v.note) box.append(el("p", "pl-hint pl-note2", v.note));
  if (v.explanation) box.append(el("h3", "", "Koliko smo sigurni"), el("p", "pl-conf", v.explanation.confidence));
  if (v.cannotSee.length) {
    const d = el("details", "pl-cs");
    d.append(el("summary", "", "Šta podaci ne vide, provjerite sami"));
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
  box.append(actions, el("p", "pl-hint", `${SPOT.radiusNote} Odluku o lokaciji donosi čovjek.`));

  // bars grow from zero (transform only), a few ms apart
  requestAnimationFrame(() => requestAnimationFrame(() => box.querySelectorAll<HTMLElement>(".pl-track i").forEach((i, n) => { i.style.transitionDelay = `${Math.min(n, 8) * 30}ms`; i.style.transform = i.dataset.t ?? "none"; })));
}
