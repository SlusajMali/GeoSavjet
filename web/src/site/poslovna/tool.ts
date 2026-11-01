// Poslovna lokacija: controls on the left, map on the right, scoring in the browser with analysis/location.ts.
import { cellToLatLng } from "h3-js";
import {
  topPlaces,
  type FeatureCell, type FeatureSet, type LocationConfig, type Place, type ScoredCell,
} from "../../analysis/location";
import {
  CANNOT_SEE_GENERAL, EXPLAIN_BLOCK, LAYER_LABEL, SOURCES, VIEW_LABEL, VIEW_NOTE, WEIGHT_NOTE,
  cellsText, competitorsText, demandShares, explainCell, numText, percentText, type ViewKey,
} from "../../explain/location-tool";
import type { Boundaries } from "../../data/extras";
import { loadConfig, loadFeatures, loadMunicipalities, loadPoints, loadRoads, type Points } from "./data";
import { COLOUR, HexMap, type HexItem } from "./map";
import { Scorer } from "./scorer";
import { RAMP, SCORE_EDGES, applyMultipliers, binOf, isNeutral, neutral, populationEdges, type Multipliers } from "./model";

const $ = <T extends HTMLElement>(sel: string, root: ParentNode = document) => {
  const e = root.querySelector<T>(sel);
  if (!e) throw new Error(`Missing element ${sel}`);
  return e;
};
function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
const chip = (label: "stvarni podaci" | "procjena" | "demo") => el("span", `chip ${label === "stvarni podaci" ? "real" : label === "procjena" ? "est" : "demo"}`, label);
const stacked = () => matchMedia("(max-width: 1100px)").matches;
const LEFT_PX = () => (stacked() ? 40 : 300);
const SHEET_PX = () => (stacked() ? 0 : 392);

const VIEWS: ViewKey[] = ["score", "demand", "competition", "people"];
const RES_AREA = { 8: "oko 0,7 km² po ćeliji", 9: "oko 0,1 km² po ćeliji" } as const;
const ALL_CATS = ["cafe", "restaurant", "pharmacy", "clinic", "supermarket", "school", "university", "lodging", "attraction", "transit", "workplace", "courier", "shop_any"];

interface State {
  type: string;
  slug: string | null;
  fine: boolean;
  view: ViewKey;
  mult: Multipliers;
  cats: Set<string>;
  roads: boolean;
  selected: string | null;
}

interface Current {
  fs: FeatureSet;
  key: string;
  byId: Map<string, FeatureCell>;
  scored: ScoredCell[];
  byScoredId: Map<string, ScoredCell>;
  cfg: LocationConfig;
  places: Place[];
  muniName: string;
  res: 8 | 9;
  noSignal: boolean;
  edges: number[];
}

export async function initPoslovnaTool(root: HTMLElement): Promise<void> {
  const [cfg, boundaries] = await Promise.all([loadConfig(), loadMunicipalities()]);
  const typeKeys = Object.keys(cfg.business_types);
  const q = new URLSearchParams(location.search);
  const slugs = boundaries.features.map((f) => f.properties.slug);
  const state: State = {
    type: typeKeys.includes(q.get("tip") ?? "") ? q.get("tip")! : "kafic",
    slug: q.has("opstina") ? (slugs.includes(q.get("opstina")!) ? q.get("opstina") : null) : "podgorica",
    fine: q.get("mreza") !== "8",
    view: "score",
    mult: neutral(cfg.business_types.kafic),
    cats: new Set(),
    roads: true,
    selected: null,
  };
  state.mult = neutral(cfg.business_types[state.type]);
  state.cats = new Set(Object.keys(cfg.business_types[state.type].competitors));

  root.innerHTML = template(cfg, boundaries, typeKeys);
  const ui = {
    types: root.querySelectorAll<HTMLInputElement>('input[name="pl-type"]'),
    muni: $<HTMLSelectElement>("#pl-muni", root),
    res8: $<HTMLInputElement>("#pl-res8", root),
    res9: $<HTMLInputElement>("#pl-res9", root),
    resNote: $("#pl-resnote", root),
    views: root.querySelectorAll<HTMLInputElement>('input[name="pl-view"]'),
    weights: $("#pl-weights", root),
    weightsDet: $<HTMLDetailsElement>("#pl-weights-det", root),
    layersDet: $<HTMLDetailsElement>("#pl-layers-det", root),
    layers: $("#pl-layers", root),
    reset: $<HTMLButtonElement>("#pl-reset", root),
    sum: $("#pl-sum", root),
    hover: $("#pl-hover", root),
    whole: $<HTMLButtonElement>("#pl-whole", root),
    top: $("#pl-top", root),
    legend: $("#pl-legend", root),
    sheet: $("#pl-sheet", root),
    mapEl: $("#pl-map", root),
  };
  if (stacked()) { ui.weightsDet.open = false; ui.layersDet.open = false; }

  const scorer = new Scorer();
  let cur: Current | null = null;
  let points: Points | null = null;
  let seq = 0;

  const map = new HexMap(ui.mapEl, boundaries, {
    onHex: (id) => selectCell(id, false),
    onMuni: (slug) => chooseMunicipality(slug),
    onHover: (h) => {
      if (!h || !cur) { ui.hover.textContent = ""; return; }
      ui.hover.textContent = state.view === "people" ? `${VIEW_LABEL.people}: ${numText(h.v, 0)}` : `${VIEW_LABEL[state.view]}: ${h.v} od 100`;
    },
  });

  if (import.meta.env.DEV) (window as unknown as { __plmap: unknown }).__plmap = map.map;

  // ---------- controls: build and sync ----------
  const baseType = () => cfg.business_types[state.type];
  const effectiveRes = (): 8 | 9 => (state.slug && state.fine && (baseType().max_res ?? 9) === 9 ? 9 : 8);

  function syncControls() {
    ui.types.forEach((i) => (i.checked = i.value === state.type));
    ui.muni.value = state.slug ?? "";
    const canFine = !!state.slug && (baseType().max_res ?? 9) === 9;
    ui.res9.disabled = !canFine;
    ui.whole.textContent = state.slug ? "Cijela opština" : "Cijela Crna Gora";
    ui.res8.checked = effectiveRes() === 8;
    ui.res9.checked = effectiveRes() === 9;
    ui.resNote.textContent = !state.slug ? "Fina mreža traži izbor opštine." : !canFine ? "Za ovaj tip je krug od 4 km prevelik za finu mrežu, pa ostaje gruba." : "Fina mreža se računa samo za jednu opštinu.";
    ui.views.forEach((i) => (i.checked = i.value === state.view));
    ui.reset.disabled = isNeutral(state.mult);
    const url = new URL(location.href);
    url.searchParams.set("tip", state.type);
    if (state.slug) url.searchParams.set("opstina", state.slug); else url.searchParams.set("opstina", "");
    url.searchParams.set("mreza", String(effectiveRes()));
    history.replaceState(null, "", url);
  }

  function buildWeights() {
    const t = baseType();
    const box = ui.weights;
    box.replaceChildren();
    const row = (group: "pop" | "lambda" | "attractors" | "competitors", key: string, label: string, base: number, fmt: (v: number) => string, max = 250) => {
      const wrap = el("div", "pl-w");
      const head = el("div", "pl-wh");
      const name = el("label", "", label);
      const id = `pl-w-${group}-${key}`;
      name.htmlFor = id;
      const val = el("span", "mono");
      head.append(name, val);
      const input = el("input");
      input.type = "range"; input.id = id; input.min = "0"; input.max = String(max); input.step = "10";
      const get = () => (group === "pop" || group === "lambda" ? state.mult[group] : state.mult[group][key]);
      const paint = () => {
        input.value = String(Math.round(get() * 100));
        input.style.setProperty("--p", `${(Number(input.value) / max) * 100}%`);
        const m = get();
        val.textContent = m === 1 ? fmt(base) : `${fmt(base * m)} (privremeno ${fmt(base)})`;
        wrap.classList.toggle("changed", m !== 1);
      };
      input.addEventListener("input", () => {
        const v = Number(input.value) / 100;
        if (group === "pop" || group === "lambda") state.mult[group] = v; else state.mult[group][key] = v;
        paint();
        ui.reset.disabled = isNeutral(state.mult);
        scheduleRecompute();
      });
      wrap.append(head, input);
      paint();
      return wrap;
    };
    const g = (title: string) => box.append(el("h4", "mono", title));
    g("Potražnja");
    box.append(row("pop", "pop", "Stanovnici u krugu", t.pop, (v) => `${numText(v, 2)} po stanovniku`));
    for (const k of Object.keys(t.attractors)) box.append(row("attractors", k, LAYER_LABEL[k] ?? k, t.attractors[k], (v) => `${numText(v, 0)} ljudi po mjestu`, 300));
    if (!Object.keys(t.attractors).length) box.append(el("p", "pl-hint", "Za ovaj tip nema dodatnih privlačnika, računa se samo broj stanovnika."));
    g("Konkurencija");
    for (const k of Object.keys(t.competitors)) box.append(row("competitors", k, LAYER_LABEL[k] ?? k, t.competitors[k], (v) => `težina ${numText(v, 2)}`));
    box.append(row("lambda", "lambda", "Koliko konkurencija umanjuje ocjenu", t.lambda, (v) => numText(v, 2)));
  }

  function buildLayers() {
    const t = baseType();
    const comp = Object.keys(t.competitors);
    const attr = Object.keys(t.attractors);
    const other = ALL_CATS.filter((c) => !comp.includes(c) && !attr.includes(c));
    const box = ui.layers;
    box.replaceChildren();
    const group = (title: string, cats: string[], colour: string) => {
      if (!cats.length) return;
      box.append(el("h4", "mono", title));
      for (const c of cats) {
        const lab = el("label", "pl-chk");
        const inp = el("input");
        inp.type = "checkbox"; inp.checked = state.cats.has(c); inp.dataset.cat = c;
        inp.addEventListener("change", () => { if (inp.checked) state.cats.add(c); else state.cats.delete(c); applyPointStyle(); });
        const sw = el("i", "pl-sw"); sw.style.background = colour;
        const n = el("span", "mono dim"); n.dataset.count = c; n.textContent = points ? numText(points.points[c]?.length ?? 0, 0) : "";
        lab.append(inp, sw, el("span", "", LAYER_LABEL[c] ?? c), n);
        box.append(lab);
      }
    };
    group("Konkurenti ovog tipa", comp, COLOUR.melon);
    group("Privlačnici ovog tipa", attr, COLOUR.ink);
    group("Ostala mjesta", other, COLOUR.green);
    const roads = el("label", "pl-chk");
    const ri = el("input"); ri.type = "checkbox"; ri.checked = state.roads;
    ri.addEventListener("change", () => { state.roads = ri.checked; map.setRoadsVisible(state.roads); });
    const rs = el("i", "pl-sw line");
    roads.append(ri, rs, el("span", "", "Glavni putevi"));
    box.append(el("h4", "mono", "Podloga"), roads);
  }

  function applyPointStyle() {
    const t = baseType();
    map.setPointStyle([...state.cats], Object.keys(t.competitors), Object.keys(t.attractors));
    renderLegend();
  }

  // ---------- computing ----------
  let timer = 0;
  function scheduleRecompute() {
    clearTimeout(timer);
    timer = window.setTimeout(() => void recompute(), 70);
  }

  async function refresh(fit: boolean) {
    const my = ++seq;
    syncControls();
    ui.sum.classList.remove("err");
    ui.sum.textContent = "Učitavam podatke...";
    try {
      const fs = await loadFeatures(effectiveRes(), state.slug);
      if (my !== seq) return;
      cur = { fs, key: fs.res === 9 ? `r9:${state.slug}` : "r8", byId: new Map(fs.cells.map((c) => [c.id, c])), scored: [], byScoredId: new Map(), cfg, places: [], muniName: "", res: fs.res, noSignal: false, edges: SCORE_EDGES };
      await map.ready;
      map.focusMunicipality(state.slug);
      await recompute();
      if (fit && my === seq) fitInteresting();
    } catch (e) {
      ui.sum.classList.add("err");
      ui.sum.textContent = e instanceof Error ? e.message : "Podaci se nisu učitali.";
    }
  }

  let rseq = 0;
  async function recompute(): Promise<void> {
    if (!cur) return;
    const my = ++rseq;
    const t0 = performance.now();
    const typeKey = state.type;
    const t = applyMultipliers(baseType(), state.mult);
    const cfg2: LocationConfig = { ...cfg, business_types: { ...cfg.business_types, [typeKey]: t } };
    const { fs, key } = cur;
    const muni = state.slug ? fs.municipalities.indexOf(muniNameOf(state.slug)) : -1;
    ui.sum.classList.add("busy");
    let result: Awaited<ReturnType<Scorer["score"]>>;
    try {
      result = await scorer.score(key, fs, typeKey, cfg2, muni, (d, n) => { if (my === rseq) ui.sum.textContent = `Računam opštinu ${d} od ${n}...`; });
    } catch (e) {
      if (my === rseq) { ui.sum.classList.remove("busy"); ui.sum.classList.add("err"); ui.sum.textContent = e instanceof Error ? e.message : "Račun nije uspio."; }
      return;
    }
    if (!result || my !== rseq || !cur) return;
    ui.sum.classList.remove("busy");
    const { scored, places } = result;
    const noSignal = scored.length === 0 || Math.max(...scored.map((s) => s.score)) === 0;
    Object.assign(cur, { scored, cfg: cfg2, places, noSignal, muniName: muni >= 0 ? fs.municipalities[muni] : "Crna Gora", byScoredId: new Map(scored.map((s) => [s.id, s])) });
    paintHexes();
    map.setPins(places.map((p, i) => ({ lon: p.lon, lat: p.lat, rank: i + 1 })), (r) => selectCell(places[r - 1].id, true));
    renderSummary(performance.now() - t0);
    renderTop();
    if (state.selected && cur.byScoredId.has(state.selected)) renderSheet();
    else clearSelection();
  }

  function paintHexes() {
    if (!cur) return;
    const { scored, byId } = cur;
    const value = (s: ScoredCell): number =>
      state.view === "score" ? s.score : state.view === "demand" ? Math.round(s.demand * 100) : state.view === "competition" ? Math.round(s.competition * 100) : byId.get(s.id)?.pop ?? 0;
    const vals = scored.map(value);
    cur.edges = state.view === "people" ? populationEdges(vals) : SCORE_EDGES;
    const items: HexItem[] = scored.map((s, i) => ({ id: s.id, v: state.view === "people" ? Math.round(vals[i]) : vals[i], b: binOf(vals[i], cur!.edges) }));
    map.setHexes(items);
    renderLegend();
  }

  /** Zoom to where the good cells are, unless the opština is small enough to show whole. */
  function fitInteresting() {
    if (!cur) return;
    const whole = map.municipalityBox(state.slug);
    const wide = whole[2] - whole[0];
    const good = cur.scored.filter((s) => s.score >= 50 && !cur!.noSignal);
    if (!state.slug || wide < 0.22 || good.length < 3) return map.fitBox(whole, LEFT_PX());
    let w = 180, s2 = 90, e = -180, n = -90;
    for (const g of good) {
      const [la, lo] = cellToLatLng(g.id);
      if (lo < w) w = lo; if (lo > e) e = lo; if (la < s2) s2 = la; if (la > n) n = la;
    }
    const padX = Math.max(0.012, (e - w) * 0.25), padY = Math.max(0.01, (n - s2) * 0.25);
    map.fitBox([w - padX, s2 - padY, e + padX, n + padY], LEFT_PX());
  }

  function muniNameOf(slug: string): string {
    return boundaries.features.find((f) => f.properties.slug === slug)?.properties.name ?? "";
  }

  // ---------- selection and sheet ----------
  function selectCell(id: string, scrollToSheet: boolean) {
    if (!cur || !cur.byScoredId.has(id)) return;
    state.selected = id;
    renderSheet();
    const [la, lo] = cellToLatLng(id);
    map.reveal(lo, la, SHEET_PX());
    if (scrollToSheet && stacked()) {
      const r = ui.sheet.getBoundingClientRect();
      if (r.top > innerHeight - 120) ui.sheet.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    }
  }

  function clearSelection() {
    state.selected = null;
    map.select(null, null);
    ui.sheet.hidden = true;
    ui.sheet.replaceChildren();
    ui.top.querySelectorAll("button").forEach((b) => b.removeAttribute("aria-current"));
  }

  function placeFor(id: string): Place | null {
    if (!cur) return null;
    const s = cur.byScoredId.get(id);
    if (!s) return null;
    return cur.places.find((p) => p.id === id) ?? topPlaces([s], cur.fs, cur.cfg, state.type, 1)[0] ?? null;
  }

  function renderSheet() {
    if (!cur || !state.selected) return;
    const place = placeFor(state.selected);
    if (!place) return clearSelection();
    const t = cur.cfg.business_types[state.type];
    const rankIdx = cur.places.findIndex((p) => p.id === place.id);
    const rank = rankIdx >= 0 ? rankIdx + 1 : null;
    const ex = explainCell(place, state.type, t, cur.fs.municipalities[place.muni] ?? cur.muniName, rank);
    map.select(place.id, { lon: place.lon, lat: place.lat, r: t.radius_m });
    ui.top.querySelectorAll("button").forEach((b, i) => (i + 1 === rank ? b.setAttribute("aria-current", "true") : b.removeAttribute("aria-current")));
    fillSheet(ui.sheet, ex, place, t.lambda, t.radius_m, rank, demandShares(place, t), () => { clearSelection(); }, () => map.flyTo(place.lon, place.lat, cur!.res === 9 ? 15 : 13.5, SHEET_PX()));
    ui.sheet.hidden = false;
  }

  function renderTop() {
    if (!cur) return;
    ui.top.replaceChildren();
    ui.top.append(el("h3", "mono", "Tri najbolja mjesta"));
    if (!state.slug) {
      ui.top.append(el("p", "pl-hint", "Ocjene su relativne unutar opštine, pa je najbolja tri mjesta moguće naći samo kad izaberete opštinu."));
      return;
    }
    if (cur.noSignal) {
      ui.top.append(el("p", "pl-hint", cur.scored.length ? "Sa ovim težinama nijedna ćelija nema potražnju veću od konkurencije." : "U ovoj opštini nema upisanih mjesta ni stanovnika u mreži, pa nema šta da se ocijeni."));
      return;
    }
    const ol = el("ol");
    cur.places.forEach((p, i) => {
      const b = el("button");
      b.type = "button";
      b.append(el("b", "", String(i + 1)), el("span", "pl-sc", String(p.score)));
      const info = el("span", "pl-ti");
      info.append(el("span", "", `${numText(Math.round(p.breakdown.peopleInCatchment / 10) * 10, 0)} ljudi u krugu`), el("span", "mono dim", p.breakdown.competitors.count === 0 ? "bez upisanih konkurenata" : competitorsText(p.breakdown.competitors.count)));
      b.append(info);
      b.addEventListener("click", () => { selectCell(p.id, true); map.flyTo(p.lon, p.lat, cur!.res === 9 ? 14 : 12.5, SHEET_PX()); });
      const li = el("li");
      li.append(b);
      ol.append(li);
    });
    ui.top.append(ol);
    if (cur.places.length < 3) ui.top.append(el("p", "pl-hint", "Manje od tri mjesta ima dovoljan razmak jedno od drugog."));
  }

  function renderSummary(ms: number) {
    if (!cur) return;
    const t = baseType();
    const n = cur.scored.length;
    const where = state.slug ? `opština ${cur.muniName}` : "cijela Crna Gora, svaka opština za sebe";
    const nPlaces = Object.keys(t.competitors).reduce((s, c) => {
      const i = cur!.fs.categories.indexOf(c);
      return s + cur!.scored.reduce((a, sc) => a + (cur!.byId.get(sc.id)?.cnt[i] ?? 0), 0);
    }, 0);
    ui.sum.replaceChildren();
    ui.sum.append(
      el("b", "", `${t.label}, ${where}`),
      el("span", "mono dim", `${cellsText(n)} (H3 ${cur.res}), krug ${numText(t.radius_m, 0)} m, ${competitorsText(nPlaces)}, računanje ${Math.max(1, Math.round(ms))} ms`),
    );
    ui.sum.setAttribute("aria-live", "polite");
  }

  function renderLegend() {
    if (!cur) return;
    ui.legend.replaceChildren();
    const head = el("div", "pl-lh");
    head.append(el("b", "", VIEW_LABEL[state.view]), chip("procjena"));
    ui.legend.append(head);
    const e = cur.edges;
    const fmt = (i: number): string => {
      const lo = i === 0 ? 0 : e[i - 1];
      const hi = i === 4 ? null : e[i] - 1;
      if (state.view === "people") return hi === null ? `${numText(lo, 0)} i više` : i === 0 ? `do ${numText(hi, 0)}` : `${numText(lo, 0)} do ${numText(hi, 0)}`;
      return hi === null ? `${lo} i više` : `${lo} do ${hi}`;
    };
    const ramp = el("ol", "pl-ramp");
    for (let i = 4; i >= 0; i--) {
      const li = el("li");
      const sw = el("i"); sw.style.background = RAMP[i]; sw.style.opacity = i === 0 ? "0.7" : "1";
      li.append(sw, el("span", "mono", fmt(i)));
      ramp.append(li);
    }
    ui.legend.append(ramp, el("p", "pl-note", VIEW_NOTE[state.view]));
    const active = [...state.cats];
    if (active.length) {
      const t = baseType();
      const pts = el("div", "pl-lp");
      pts.append(chip("stvarni podaci"));
      const role = (c: string) => (c in t.competitors ? COLOUR.melon : c in t.attractors ? COLOUR.ink : COLOUR.green);
      const seen = new Set<string>();
      for (const c of active) {
        const r = role(c);
        if (seen.has(r)) continue;
        seen.add(r);
        const s = el("span", "mono");
        const dot = el("i", "pl-sw"); dot.style.background = r;
        s.append(dot, r === COLOUR.melon ? "konkurenti" : r === COLOUR.ink ? "privlačnici" : "ostalo");
        pts.append(s);
      }
      ui.legend.append(pts);
    }
  }

  // ---------- events ----------
  function chooseMunicipality(slug: string | null) {
    if (slug === state.slug) return;
    state.slug = slug;
    state.selected = null;
    void refresh(true);
  }

  function chooseType(key: string) {
    if (key === state.type) return;
    state.type = key;
    state.mult = neutral(baseType());
    state.cats = new Set(Object.keys(baseType().competitors));
    buildWeights();
    buildLayers();
    applyPointStyle();
    state.selected = null;
    void refresh(false);
  }

  ui.types.forEach((i) => i.addEventListener("change", () => i.checked && chooseType(i.value)));
  ui.muni.addEventListener("change", () => chooseMunicipality(ui.muni.value || null));
  ui.res8.addEventListener("change", () => { if (ui.res8.checked) { state.fine = false; void refresh(false); } });
  ui.res9.addEventListener("change", () => { if (ui.res9.checked) { state.fine = true; void refresh(false); } });
  ui.views.forEach((i) => i.addEventListener("change", () => { if (i.checked) { state.view = i.value as ViewKey; paintHexes(); } }));
  ui.whole.addEventListener("click", () => map.fitBox(map.municipalityBox(state.slug), LEFT_PX()));
  ui.reset.addEventListener("click", () => { state.mult = neutral(baseType()); buildWeights(); ui.reset.disabled = true; void recompute(); });

  buildWeights();
  buildLayers();
  renderExplain($("#pl-expl"));
  await refresh(true);

  // heavy but optional layers load after the first result is on the screen
  void map.ready.then(async () => {
    try {
      const [p, r] = await Promise.all([loadPoints(), loadRoads()]);
      points = p;
      map.setPoints(p);
      map.setRoads(r);
      applyPointStyle();
      ui.layers.querySelectorAll<HTMLElement>("[data-count]").forEach((n) => (n.textContent = numText(p.points[n.dataset.count!]?.length ?? 0, 0)));
    } catch {
      ui.layers.append(el("p", "pl-hint", "Slojevi mjesta i puteva se nisu učitali."));
    }
  });

  if (import.meta.env.DEV && q.has("breakui")) {
    const { worstCase } = await import("./breakui");
    worstCase(ui.sheet, ui.top, ui.sum);
  }
}

// ---------- DOM templates ----------
function template(cfg: LocationConfig, b: Boundaries, typeKeys: string[]): string {
  const collator = new Intl.Collator("bs");
  const munis = [...b.features].sort((x, y) => collator.compare(x.properties.name, y.properties.name));
  return `
  <div class="pl-grid">
    <div class="pl-ctl solid" data-lenis-prevent>
      <fieldset class="pl-f"><legend class="mono">Vrsta posla</legend>
        <div class="pl-types">${typeKeys.map((k) => `<label class="opt"><input type="radio" name="pl-type" value="${k}"><span>${cfg.business_types[k].label}</span></label>`).join("")}</div>
      </fieldset>
      <div class="pl-f"><label class="mono" for="pl-muni">Opština</label>
        <select id="pl-muni"><option value="">Cijela Crna Gora</option>${munis.map((f) => `<option value="${f.properties.slug}">${f.properties.name}</option>`).join("")}</select>
      </div>
      <fieldset class="pl-f"><legend class="mono">Mreža šestouglova</legend>
        <div class="pl-seg">
          <label class="opt"><input type="radio" name="pl-res" id="pl-res8" value="8"><span>Gruba, 8<small>${RES_AREA[8]}</small></span></label>
          <label class="opt"><input type="radio" name="pl-res" id="pl-res9" value="9"><span>Fina, 9<small>${RES_AREA[9]}</small></span></label>
        </div>
        <p class="pl-hint" id="pl-resnote"></p>
      </fieldset>
      <fieldset class="pl-f"><legend class="mono">Boje pokazuju</legend>
        <div class="pl-seg two">${VIEWS.map((v) => `<label class="opt"><input type="radio" name="pl-view" value="${v}"><span>${VIEW_LABEL[v]}</span></label>`).join("")}</div>
      </fieldset>
      <details class="pl-d" id="pl-weights-det" open><summary>Težine faktora</summary>
        <div class="pl-dh"><span class="chip demo">demo</span><span class="pl-hint">${WEIGHT_NOTE}</span></div>
        <div id="pl-weights"></div>
        <button class="btn ghost pl-reset" id="pl-reset" type="button">Vrati početne težine</button>
      </details>
      <details class="pl-d" id="pl-layers-det" open><summary>Slojevi na karti</summary>
        <div class="pl-dh"><span class="chip real">stvarni podaci</span><span class="pl-hint">OpenStreetMap, broj na desnoj strani je broj mjesta u cijeloj zemlji</span></div>
        <div id="pl-layers"></div>
      </details>
    </div>
    <div class="pl-stage">
      <div class="pl-bar"><div id="pl-sum" class="pl-sum" role="status"></div><div class="pl-bar-r"><button class="pl-x" id="pl-whole" type="button">Cijela opština</button><div id="pl-hover" class="pl-hover mono" aria-hidden="true"></div></div></div>
      <div class="pl-mapwrap">
        <div id="pl-map" class="pl-map" aria-label="Karta Crne Gore sa šestouglovima ocjene"></div>
        <div id="pl-top" class="pl-top solid"></div>
        <div id="pl-legend" class="pl-legend solid"></div>
        <aside id="pl-sheet" class="pl-sheet solid" data-lenis-prevent hidden aria-label="Objašnjenje izabranog mjesta"></aside>
      </div>
      <p class="pl-credit mono dim">Podaci: OpenStreetMap, WorldPop 2020, geoBoundaries. Karta bez podloge sa spoljnog servera. Vazdušna udaljenost, ne po putu.</p>
    </div>
  </div>`;
}

export function fillSheet(
  box: HTMLElement,
  ex: ReturnType<typeof explainCell>,
  place: Place,
  lambda: number,
  radius: number,
  rank: number | null,
  shares: ReturnType<typeof demandShares>,
  onClose: () => void,
  onZoom: () => void,
) {
  box.replaceChildren();
  const top = el("div", "pl-sh");
  top.append(el("span", "mono", rank ? `Mjesto ${rank} od 3` : "Izabrana ćelija"));
  const close = el("button", "pl-x", "Zatvori");
  close.type = "button";
  close.addEventListener("click", onClose);
  top.append(close);
  box.append(top, el("h3", "", ex.headline));

  const bars = el("div", "pl-bars");
  const bar = (label: string, f: number, note: string) => {
    const r = el("div", "pl-bar2");
    const l = el("div", "pl-bl");
    l.append(el("span", "", label), el("span", "mono", note));
    const track = el("div", "pl-track");
    const fill = el("i");
    fill.style.transform = "scaleX(0)";
    fill.dataset.t = `scaleX(${Math.max(0.02, Math.min(1, f))})`;
    track.append(fill);
    r.append(l, track);
    return r;
  };
  bars.append(bar("Potražnja", place.demand, percentText(place.demand)), bar("Konkurencija", place.competition, percentText(place.competition)));
  box.append(bars);
  box.append(el("p", "pl-formula mono", `ocjena = 100 × (potražnja minus ${numText(lambda, 2)} × konkurencija), krug ${numText(radius, 0)} m`));

  if (shares.length) {
    box.append(el("h4", "mono", "Od čega je potražnja"));
    const list = el("div", "pl-shares");
    for (const s of shares) list.append(bar(s.label, s.share, percentText(s.share)));
    box.append(list, el("p", "pl-hint", "Približno, bez opadanja s udaljenošću koje se koristi u ocjeni."));
  }

  box.append(el("h4", "mono", "Šta je u krugu"));
  const ul = el("ul", "pl-lines");
  for (const l of ex.lines) {
    const li = el("li");
    li.append(el("span", "", l.text), chip(l.label));
    ul.append(li);
  }
  box.append(ul);

  box.append(el("h4", "mono", "Koliko smo sigurni"));
  box.append(el("p", "", ex.confidence));
  box.append(el("h4", "mono", "Šta podaci ne vide"));
  const ns = el("ul", "pl-ns");
  for (const t of ex.cannotSee) ns.append(el("li", "", t));
  box.append(ns);
  const zoom = el("button", "btn ghost pl-zoom", "Približi na mapi");
  zoom.type = "button";
  zoom.addEventListener("click", onZoom);
  box.append(zoom, el("p", "pl-hint", "Odluku o lokaciji donosi čovjek. Težine su privremene, čeka potvrdu stručnjaka."));
  // bars grow from zero (transform only), a few ms apart
  requestAnimationFrame(() => requestAnimationFrame(() => box.querySelectorAll<HTMLElement>(".pl-track i").forEach((i, n) => { i.style.transitionDelay = `${Math.min(n, 8) * 30}ms`; i.style.transform = i.dataset.t ?? "none"; })));
}

function renderExplain(root: HTMLElement) {
  root.innerHTML = `
    <div class="pl-eh" data-io><h2><span class="ln"><span>Šta stoji</span></span><span class="ln"><span class="bl" style="--d:110ms">iza ocjene.</span></span></h2></div>
    <div class="pl-ec">
      ${EXPLAIN_BLOCK.map((b, i) => `<div class="fade" data-io style="--d:${i * 70}ms"><h3>${b.h}</h3><p>${b.p}</p></div>`).join("")}
      <div class="fade" data-io><h3>Šta ne vidimo, nabrojano</h3><ul class="pl-ns">${CANNOT_SEE_GENERAL.map((t) => `<li>${t}</li>`).join("")}</ul></div>
      <div class="fade" data-io><h3>Izvori</h3>
        <table class="pl-src"><tbody>${SOURCES.map((s) => `<tr><td>${s.what}</td><td class="mono dim">${s.source}</td><td><span class="chip ${s.label === "stvarni podaci" ? "real" : s.label === "procjena" ? "est" : "demo"}">${s.label}</span></td></tr>`).join("")}</tbody></table>
      </div>
    </div>`;
}
