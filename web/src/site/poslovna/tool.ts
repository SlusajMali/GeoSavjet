// Poslovna lokacija: one composition (intro and controls, map, results, GEO), scoring in the browser with analysis/location.ts,
// and a click anywhere on the map analyses that spot with analysis/spot.ts.
import { cellToLatLng } from "h3-js";
import {
  topPlaces,
  type FeatureCell, type FeatureSet, type LocationConfig, type Place, type ScoredCell,
} from "../../analysis/location";
import { SPOT_RADII, analyseSpot, countInRing, nearestOf, normsOf, type Norm, type PointsData, type SpotRadius, type SpotResult } from "../../analysis/spot";
import {
  CANNOT_SEE_GENERAL, EXPLAIN_BLOCK, LAYER_LABEL, SOURCES, SPOT, VIEW_LABEL, VIEW_NOTE, WEIGHT_NOTE,
  cellsText, competitorsText, explainCell, numText, type ViewKey,
} from "../../explain/location-tool";
import type { Boundaries } from "../../data/extras";
import { COSTING_LABEL, SOURCES as API, google, isochrone, livePoints, routeTo, searchPlaces, type Costing } from "./api";
import { loadConfig, loadFeatures, loadMunicipalities, loadPoints, loadRoads, type Points, type Roads } from "./data";
import { mountGeoTeaser, type GeoTeaser } from "./geo-teaser";
import { isStacked, mountComposition, type Layout } from "./layout";
import { COLOUR, HexMap, type HexItem, type PointGroup } from "./map";
import { RAMP, SCORE_EDGES, applyMultipliers, binOf, isNeutral, neutral, populationEdges, type Multipliers } from "./model";
import type { BaseMode } from "./basemap";
import { chip, renderSpot, type RouteView } from "./spotview";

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

/** One collapsible group in a tool tab; groups with the same `name` open one at a time. */
function group(parent: HTMLElement, name: string, title: string, open: boolean): HTMLElement {
  const d = el("details", "pl-grp");
  d.setAttribute("name", name);
  d.open = open;
  d.append(el("summary", "", title));
  const body = el("div", "pl-gb");
  d.append(body);
  parent.append(d);
  return body;
}

type HexView = ViewKey | "off";
const HEX_VIEWS: HexView[] = ["score", "demand", "competition", "people", "off"];
const HEX_LABEL: Record<HexView, string> = { ...VIEW_LABEL, off: "Bez šestouglova" };
const RES_AREA = { 8: "oko 0,7 km² po ćeliji", 9: "oko 0,1 km² po ćeliji" } as const;
const BASES: Array<{ k: BaseMode; label: string }> = [{ k: "streets", label: "Ulice" }, { k: "satellite", label: "Satelit" }, { k: "none", label: "Bez podloge" }];
type TabKey = "slojevi" | "tezine";
const TABS: Array<{ k: TabKey; label: string }> = [{ k: "slojevi", label: "Slojevi na karti" }, { k: "tezine", label: "Težine faktora" }];

interface Layers { comp: boolean; schools: boolean; transit: boolean; attr: boolean; roads: boolean }
const defaultLayers = (): Layers => ({ comp: true, schools: false, transit: false, attr: false, roads: true });

interface State {
  type: string;
  slug: string | null;
  pendingType: string;
  pendingSlug: string | null;
  fine: boolean;
  view: HexView;
  mult: Multipliers;
  layers: Layers;
  base: BaseMode;
  radius: SpotRadius;
  tab: TabKey;
  costing: Costing;
}

interface Selection { lon: number; lat: number; rank: number | null }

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
  norms: Map<number, Norm>;
  scoresByMuni: Map<number, number[]>;
}

export async function initPoslovnaTool(root: HTMLElement): Promise<void> {
  const [cfg, boundaries] = await Promise.all([loadConfig(), loadMunicipalities()]);
  const typeKeys = Object.keys(cfg.business_types);
  const q = new URLSearchParams(location.search);
  const slugs = boundaries.features.map((f) => f.properties.slug);
  const type0 = typeKeys.includes(q.get("tip") ?? "") ? q.get("tip")! : "kafic";
  const slug0 = q.has("opstina") ? (slugs.includes(q.get("opstina")!) ? q.get("opstina") : null) : "podgorica";
  const state: State = {
    type: type0, slug: slug0, pendingType: type0, pendingSlug: slug0,
    fine: q.get("mreza") !== "8",
    view: "score",
    mult: neutral(cfg.business_types[type0]),
    layers: defaultLayers(),
    base: "streets",
    radius: 500,
    tab: "slojevi",
    costing: "pedestrian",
  };

  root.innerHTML = template(cfg, boundaries, typeKeys);
  const layout: Layout = mountComposition(root);
  const ui = {
    types: root.querySelectorAll<HTMLInputElement>('input[name="pl-type"]'),
    muni: $<HTMLSelectElement>("#pl-muni", root),
    go: $<HTMLButtonElement>("#pl-go", root),
    sum: $("#pl-sum", root),
    howT: $("#pl-how-t", root),
    top: $("#pl-top", root),
    legend: $("#pl-legend", root),
    credit: $("#pl-credit", root),
    mapEl: $("#pl-map", root),
    whole: $<HTMLButtonElement>("#pl-whole", root),
    bases: root.querySelectorAll<HTMLInputElement>('input[name="pl-base"]'),
    tabs: root.querySelectorAll<HTMLButtonElement>(".pl-tab"),
    panes: { slojevi: $("#pl-tp-slojevi", root), tezine: $("#pl-tp-tezine", root) } as Record<TabKey, HTMLElement>,
    spot: $("#pl-spot", root),
    hint: $("#pl-hint", root),
    mapp: $(".pl-mapp", root),
    mid: $<HTMLButtonElement>("#pl-mid", root),
    geo: $("#pl-geo", root),
    q: $<HTMLInputElement>("#pl-q", root),
    hits: $("#pl-hits", root),
  };

  const scorer = new (await import("./scorer")).Scorer();
  let cur: Current | null = null;
  let points: Points | null = null;
  let roads: Roads | null = null;
  let extrasP: Promise<void> | null = null;
  let seq = 0;
  let sel: Selection | null = null;
  let hoverText = "";
  void COSTING_LABEL;

  const geo: GeoTeaser = mountGeoTeaser(ui.geo, () => ({
    municipality: cur?.muniName ?? "",
    type: baseType().label,
    summary: cur?.places.map((p, i) => `${String.fromCharCode(65 + i)} ${p.score}`).join(", ") ?? "",
  }));

  const map = new HexMap(ui.mapEl, boundaries, {
    onSpot: (lon, lat) => void analyse(lon, lat, null),
    onHover: (h) => {
      hoverText = !h || !cur ? "" : state.view === "people" ? `${VIEW_LABEL.people}: ${numText(h.v, 0)}` : `${HEX_LABEL[state.view]}: ${h.v} od 100`;
      const n = ui.legend.querySelector(".pl-hv");
      if (n) n.textContent = hoverText;
    },
    onBaseError: () => { ui.credit.textContent = SPOT.basemapDown; },
  });
  if (import.meta.env.DEV) (window as unknown as { __plmap: unknown }).__plmap = map.map;

  const baseType = () => cfg.business_types[state.type];
  const effectiveRes = (): 8 | 9 => (state.slug && state.fine && (baseType().max_res ?? 9) === 9 ? 9 : 8);
  const letter = (rank: number) => String.fromCharCode(64 + rank);

  // ---------- controls ----------
  function syncControls() {
    ui.types.forEach((i) => (i.checked = i.value === state.pendingType));
    ui.muni.value = state.pendingSlug ?? "";
    ui.whole.textContent = state.slug ? "Cijela opština" : "Cijela Crna Gora";
    ui.bases.forEach((i) => (i.checked = i.value === state.base));
    const canFine = !!state.slug && (baseType().max_res ?? 9) === 9;
    root.querySelectorAll<HTMLInputElement>('input[name="pl-res"]').forEach((i) => {
      i.disabled = i.value === "9" && !canFine;
      i.checked = Number(i.value) === effectiveRes();
    });
    const note = root.querySelector("#pl-resnote");
    if (note) note.textContent = !state.slug ? "Fina mreža traži izbor opštine." : !canFine ? "Za ovaj tip je krug prevelik za finu mrežu, pa ostaje gruba." : "Fina mreža se računa samo za jednu opštinu.";
    root.querySelectorAll<HTMLInputElement>('input[name="pl-view"]').forEach((i) => (i.checked = i.value === state.view));
    const reset = root.querySelector<HTMLButtonElement>("#pl-reset");
    if (reset) reset.disabled = isNeutral(state.mult);
    ui.howT.textContent = `Brojimo ljude i mjesta koja ih privlače u krugu od ${numText(baseType().radius_m, 0)} m, oduzmemo upisane konkurente i svedemo na skalu od 0 do 100 unutar opštine. Plava crta ispod mjesta je potražnja, bijela je konkurencija. Težine su privremene, čeka potvrdu stručnjaka. Udaljenost je vazdušna, ne po putu.`;
    const url = new URL(location.href);
    url.searchParams.set("tip", state.type);
    url.searchParams.set("opstina", state.slug ?? "");
    url.searchParams.set("mreza", String(effectiveRes()));
    history.replaceState(null, "", url);
  }

  function showTab(k: TabKey) {
    state.tab = k;
    ui.tabs.forEach((b) => {
      const on = b.dataset.tab === k;
      b.setAttribute("aria-selected", String(on));
      b.tabIndex = on ? 0 : -1;
    });
    (Object.keys(ui.panes) as TabKey[]).forEach((p) => (ui.panes[p].hidden = p !== k));
  }
  ui.tabs.forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab as TabKey)));
  ui.tabs.forEach((b, i) =>
    b.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      const n = (i + (e.key === "ArrowRight" ? 1 : ui.tabs.length - 1)) % ui.tabs.length;
      ui.tabs[n].focus();
      showTab(ui.tabs[n].dataset.tab as TabKey);
    }),
  );

  function buildWeights() {
    const t = baseType();
    const box = ui.panes.tezine;
    box.replaceChildren();
    const dh = el("div", "pl-dh");
    dh.append(chip("demo"), el("span", "pl-hint", WEIGHT_NOTE));
    box.append(dh);
    // the group below is filled with the sliders; the first one starts open, the rest on a click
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
        const reset = root.querySelector<HTMLButtonElement>("#pl-reset");
        if (reset) reset.disabled = isNeutral(state.mult);
        scheduleRecompute();
      });
      wrap.append(head, input);
      paint();
      return wrap;
    };
    const demand = group(box, "pl-w", "Potražnja", true);
    demand.append(row("pop", "pop", "Stanovnici u krugu", t.pop, (v) => `${numText(v, 2)} po stanovniku`));
    for (const k of Object.keys(t.attractors)) demand.append(row("attractors", k, LAYER_LABEL[k] ?? k, t.attractors[k], (v) => `${numText(v, 0)} ljudi po mjestu`, 300));
    const comp = group(box, "pl-w", "Konkurencija", false);
    for (const k of Object.keys(t.competitors)) comp.append(row("competitors", k, LAYER_LABEL[k] ?? k, t.competitors[k], (v) => `težina ${numText(v, 2)}`));
    comp.append(row("lambda", "lambda", "Koliko konkurencija umanjuje ocjenu", t.lambda, (v) => numText(v, 2)));
    const reset = el("button", "btn ghost pl-reset", "Vrati početne težine");
    reset.id = "pl-reset"; reset.type = "button"; reset.disabled = isNeutral(state.mult);
    reset.addEventListener("click", () => { state.mult = neutral(baseType()); buildWeights(); void recompute(); });
    box.append(reset);
  }

  const attrCats = () => { const t = baseType(); return Object.keys(t.attractors).filter((c) => !(c in t.competitors) && c !== "school" && c !== "transit"); };
  const countOf = (cats: string[]) => (points ? cats.reduce((s, c) => s + (points!.points[c]?.length ?? 0), 0) : null);

  function buildLayers() {
    const t = baseType();
    const box = ui.panes.slojevi;
    box.replaceChildren();
    const left = group(box, "pl-l", "Šestouglovi i mreža", true);
    const right = group(box, "pl-l", "Mjesta na karti", false);

    left.append(el("h4", "", "Šta boji šestouglove"));
    const hv = el("div", "pl-radios");
    for (const v of HEX_LABEL ? HEX_VIEWS : []) {
      const lab = el("label", "pl-chk");
      const inp = el("input"); inp.type = "radio"; inp.name = "pl-view"; inp.value = v; inp.checked = v === state.view;
      inp.addEventListener("change", () => { if (inp.checked) { state.view = v; paintHexes(); } });
      lab.append(inp, el("span", "", HEX_LABEL[v]));
      hv.append(lab);
    }
    left.append(hv);
    left.append(el("h4", "", "Gustina mreže"));
    const rv = el("div", "pl-radios");
    for (const r of [8, 9] as const) {
      const lab = el("label", "pl-chk");
      const inp = el("input"); inp.type = "radio"; inp.name = "pl-res"; inp.value = String(r);
      inp.addEventListener("change", () => { if (inp.checked) { state.fine = r === 9; void refresh(false); } });
      lab.append(inp, el("span", "", r === 8 ? `Gruba, ${RES_AREA[8]}` : `Fina, ${RES_AREA[9]}`));
      rv.append(lab);
    }
    const rn = el("p", "pl-hint"); rn.id = "pl-resnote";
    left.append(rv, rn);

    const dh = el("div", "pl-dh"); dh.append(chip("stvarni podaci"), el("span", "pl-hint", "OpenStreetMap, broj je mjesta u cijeloj zemlji"));
    right.append(dh);
    const item = (key: keyof Layers, text: string, cats: string[] | null, sw: (i: HTMLElement) => void) => {
      const lab = el("label", "pl-chk");
      const inp = el("input"); inp.type = "checkbox"; inp.checked = state.layers[key];
      inp.addEventListener("change", () => { state.layers[key] = inp.checked; if (key === "roads") map.setRoadsVisible(inp.checked); else applyPoints(); });
      const s = el("i", "pl-sw"); sw(s);
      const n = el("span", "mono dim"); n.dataset.cats = cats ? cats.join(",") : "";
      const c = cats ? countOf(cats) : null;
      n.textContent = c === null ? "" : numText(c, 0);
      lab.append(inp, s, el("span", "", text), n);
      right.append(lab);
    };
    item("comp", `Konkurenti: ${Object.keys(t.competitors).map((c) => (LAYER_LABEL[c] ?? c).toLowerCase()).join(", ")}`, Object.keys(t.competitors), (i) => { i.style.background = COLOUR.ink; i.classList.add("big"); });
    if (!(("school") in t.competitors)) item("schools", LAYER_LABEL.school, ["school"], (i) => { i.style.background = COLOUR.green; });
    if (!(("transit") in t.competitors)) item("transit", LAYER_LABEL.transit, ["transit"], (i) => { i.classList.add("ring"); i.style.borderColor = COLOUR.sand; });
    if (attrCats().length) item("attr", `Privlačnici: ${attrCats().map((c) => (LAYER_LABEL[c] ?? c).toLowerCase()).join(", ")}`, attrCats(), (i) => { i.style.background = COLOUR.sky; });
    item("roads", "Glavni putevi", null, (i) => i.classList.add("line"));
    const sv = group(box, "pl-l", "Servisi uživo", false);
    sv.classList.add("pl-svc");
    const list = el("ul");
    for (const [name, what, ok] of [[API.photon, "pretraga adrese i mjesta", true], [API.overpass, "mjesta oko tačke koju kliknete, i izvan naših fajlova", true], [API.valhalla, "put i izohrone pješice ili automobilom", true], [API.google, "ključ nije podešen, doći će preko servera", false]] as const) {
      const li = el("li");
      li.append(el("span", "", `${name}: ${what}`), ok ? chip("stvarni podaci") : el("span", "chip demo", "uskoro"));
      list.append(li);
    }
    sv.append(list);
  }

  function pointGroups(): PointGroup[] {
    const t = baseType();
    const comp = Object.keys(t.competitors);
    const g: PointGroup[] = [];
    if (state.layers.comp) for (const c of comp) g.push({ cat: c, colour: COLOUR.ink, big: true });
    if (state.layers.schools && !comp.includes("school")) g.push({ cat: "school", colour: COLOUR.green, big: false });
    if (state.layers.transit && !comp.includes("transit")) g.push({ cat: "transit", colour: COLOUR.sand, big: false, ring: true });
    if (state.layers.attr) for (const c of attrCats()) g.push({ cat: c, colour: COLOUR.sky, big: false });
    return g;
  }
  function applyPoints() { map.setPointGroups(pointGroups()); }

  ui.bases.forEach((i) => i.addEventListener("change", () => {
    if (!i.checked) return;
    state.base = i.value as BaseMode;
    map.setBaseMode(state.base);
    ui.credit.textContent = map.baseCredit;
  }));
  ui.types.forEach((i) => i.addEventListener("change", () => { if (i.checked) { state.pendingType = i.value; ui.go.classList.add("dirty"); } }));
  ui.muni.addEventListener("change", () => { state.pendingSlug = ui.muni.value || null; ui.go.classList.add("dirty"); });
  ui.go.addEventListener("click", commit);
  ui.whole.addEventListener("click", () => fitBox(map.municipalityBox(state.slug)));


  // ---------- search an address or a place (Photon) ----------
  let qTimer = 0, qCtl: AbortController | null = null, hitIdx = -1;
  const closeHits = () => { ui.hits.hidden = true; ui.q.setAttribute("aria-expanded", "false"); hitIdx = -1; };
  const hitEls = () => [...ui.hits.querySelectorAll<HTMLElement>("li[data-lon]")];
  const markHit = (i: number) => hitEls().forEach((li, n) => { li.setAttribute("aria-selected", String(n === i)); if (n === i) ui.q.setAttribute("aria-activedescendant", li.id); });
  function chooseHit(lon: number, lat: number, name: string) {
    ui.q.value = name;
    closeHits();
    map.flyTo(lon, lat, 16, [0, 0]);
    void analyse(lon, lat, null);
  }
  async function runSearch() {
    qCtl?.abort();
    const ctl = (qCtl = new AbortController());
    const text = ui.q.value;
    if (text.trim().length < 3) { closeHits(); return; }
    ui.hits.hidden = false;
    ui.q.setAttribute("aria-expanded", "true");
    ui.hits.replaceChildren(el("li", "pl-hnote", "Tražim..."));
    const r = await searchPlaces(text, ctl.signal);
    if (ctl.signal.aborted) return;
    ui.hits.replaceChildren();
    if (!r.ok) ui.hits.append(el("li", "pl-hnote", `Pretraga trenutno nije dostupna, ${r.reason}. Kliknite direktno na kartu.`));
    else if (!r.data.length) ui.hits.append(el("li", "pl-hnote", "Ništa nije nađeno u Crnoj Gori."));
    else r.data.forEach((h, i) => {
      const li = el("li", "pl-hit");
      li.id = `pl-hit-${i}`; li.setAttribute("role", "option"); li.dataset.lon = String(h.lon); li.dataset.lat = String(h.lat);
      li.append(el("b", "", h.name), el("span", "dim", h.detail));
      li.addEventListener("mousedown", (e) => e.preventDefault());
      li.addEventListener("click", () => chooseHit(h.lon, h.lat, h.name));
      ui.hits.append(li);
    });
    const foot = el("li", "pl-hnote mono");
    foot.textContent = r.ok ? `Izvor: ${r.source}, stvarni podaci.` : `Izvor: ${r.source}.`;
    if (!google.configured) foot.textContent += ` Google Places: ključ nije podešen.`;
    ui.hits.append(foot);
    hitIdx = -1;
  }
  ui.q.addEventListener("input", () => { clearTimeout(qTimer); qTimer = window.setTimeout(() => void runSearch(), 350); });
  ui.q.addEventListener("keydown", (e) => {
    const hs = hitEls();
    if (e.key === "Escape") { closeHits(); return; }
    if (!hs.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); hitIdx = (hitIdx + (e.key === "ArrowDown" ? 1 : hs.length - 1)) % hs.length; markHit(hitIdx); }
    if (e.key === "Enter") { e.preventDefault(); const li = hs[Math.max(0, hitIdx)]; chooseHit(Number(li.dataset.lon), Number(li.dataset.lat), li.querySelector("b")?.textContent ?? ""); }
  });
  ui.q.addEventListener("blur", () => setTimeout(closeHits, 120));

  const fitBox = (box: [number, number, number, number]) => { const i = layout.insets(); map.fitBox(box, i.left, i.bottom); };

  function commit() {
    ui.go.classList.remove("dirty");
    const changedType = state.pendingType !== state.type;
    if (!changedType && state.pendingSlug === state.slug) { void refresh(true); return; }
    state.type = state.pendingType;
    state.slug = state.pendingSlug;
    if (changedType) {
      state.mult = neutral(baseType());
      state.layers = defaultLayers();
      buildWeights(); buildLayers(); applyPoints(); map.setRoadsVisible(true);
    }
    clearSelection();
    void refresh(true);
  }

  // ---------- computing ----------
  let timer = 0;
  function scheduleRecompute() { clearTimeout(timer); timer = window.setTimeout(() => void recompute(), 70); }

  async function refresh(fit: boolean) {
    const my = ++seq;
    syncControls();
    ui.sum.classList.remove("err");
    ui.sum.textContent = "Učitavam podatke...";
    try {
      const fs = await loadFeatures(effectiveRes(), state.slug);
      if (my !== seq) return;
      cur = { fs, key: fs.res === 9 ? `r9:${state.slug}` : "r8", byId: new Map(fs.cells.map((c) => [c.id, c])), scored: [], byScoredId: new Map(), cfg, places: [], muniName: "", res: fs.res, noSignal: false, edges: SCORE_EDGES, norms: new Map(), scoresByMuni: new Map() };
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
    let result: Awaited<ReturnType<typeof scorer.score>>;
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
    const { norms, scoresByMuni } = normsOf(scored);
    Object.assign(cur, { scored, cfg: cfg2, places, noSignal, muniName: muni >= 0 ? fs.municipalities[muni] : "Crna Gora", byScoredId: new Map(scored.map((s) => [s.id, s])), norms, scoresByMuni });
    paintHexes();
    map.setPins(places.map((p, i) => ({ lon: p.lon, lat: p.lat, rank: i + 1 })), (r) => selectPlace(r));
    renderSummary(performance.now() - t0);
    renderTop();
    geo.setTopic(places.length > 1 ? `Pitajte GEO-a zašto je A ispred B` : "Pitajte GEO-a o ovoj ocjeni");
    if (sel) void analyse(sel.lon, sel.lat, sel.rank && places[sel.rank - 1] ? sel.rank : null, true);
  }

  function paintHexes() {
    if (!cur) return;
    const { scored, byId } = cur;
    const view = state.view === "off" ? "score" : state.view;
    const value = (s: ScoredCell): number =>
      view === "score" ? s.score : view === "demand" ? Math.round(s.demand * 100) : view === "competition" ? Math.round(s.competition * 100) : byId.get(s.id)?.pop ?? 0;
    const vals = scored.map(value);
    cur.edges = view === "people" ? populationEdges(vals) : SCORE_EDGES;
    const items: HexItem[] = scored.map((s, i) => ({ id: s.id, v: view === "people" ? Math.round(vals[i]) : vals[i], b: binOf(vals[i], cur!.edges) }));
    map.setHexes(items);
    map.setHexesVisible(state.view !== "off");
    renderLegend();
  }

  /** Zoom to where the good cells are, unless the opština is small enough to show whole. */
  function fitInteresting() {
    if (!cur) return;
    const whole = map.municipalityBox(state.slug);
    const wide = whole[2] - whole[0];
    const good = cur.scored.filter((s) => s.score >= 50 && !cur!.noSignal);
    if (!state.slug || wide < 0.22 || good.length < 3) return fitBox(whole);
    let w = 180, s2 = 90, e = -180, n = -90;
    for (const g of good) {
      const [la, lo] = cellToLatLng(g.id);
      if (lo < w) w = lo; if (lo > e) e = lo; if (la < s2) s2 = la; if (la > n) n = la;
    }
    const padX = Math.max(0.012, (e - w) * 0.25), padY = Math.max(0.01, (n - s2) * 0.25);
    fitBox([w - padX, s2 - padY, e + padX, n + padY]);
  }

  function muniNameOf(slug: string): string {
    return boundaries.features.find((f) => f.properties.slug === slug)?.properties.name ?? "";
  }

  // ---------- selection: a top place or any clicked spot ----------
  let aseq = 0;
  function clearSelection() {
    sel = null;
    ctx = null;
    aseq++;
    map.setSpot(null);
    map.setIso(null);
    map.setActivePin(null);
    ui.top.querySelectorAll("button").forEach((b) => b.removeAttribute("aria-current"));
    ui.spot.hidden = true;
    ui.spot.replaceChildren();
    ui.hint.hidden = false;
    ui.mapp.classList.remove("has-card");
  }

  function selectPlace(rank: number) {
    if (!cur) return;
    const p = cur.places[rank - 1];
    if (!p) return;
    map.flyTo(p.lon, p.lat, cur.res === 9 ? 14.5 : 13, [0, 0]);
    void analyse(p.lon, p.lat, rank);
  }

  function placeFor(id: string): Place | null {
    if (!cur) return null;
    const s = cur.byScoredId.get(id);
    if (!s) return null;
    return cur.places.find((p) => p.id === id) ?? topPlaces([s], cur.fs, cur.cfg, state.type, 1)[0] ?? null;
  }

  const PREPARED = "OpenStreetMap, pripremljeni fajl od 29. oktobra 2026";
  interface SpotCtx { lon: number; lat: number; rank: number | null; pts: PointsData | null; countsSource: string; liveNote: string | null; route: RouteView }
  let ctx: SpotCtx | null = null;
  let livePending: string | null = null;
  const idleRoute = (): RouteView => ({ costing: state.costing, state: "idle", source: API.valhalla });

  function paintSpot() {
    if (!cur || !ctx) return;
    const c = ctx;
    const t = cur.cfg.business_types[state.type];
    const res: SpotResult = analyseSpot({ fs: cur.fs, byId: cur.byId, type: t, points: c.pts, roads: roads, lon: c.lon, lat: c.lat, radius: state.radius, norms: cur.norms, scoresByMuni: cur.scoresByMuni });
    const place = placeFor(res.cellId);
    const muniName = res.muni !== null ? cur.fs.municipalities[res.muni] : "";
    const ex = place ? explainCell(place, state.type, t, muniName, c.rank) : null;
    ui.spot.hidden = false;
    renderSpot(ui.spot, {
      title: c.rank ? `Mjesto ${letter(c.rank)}` : "Izabrana tačka",
      muniName,
      result: res,
      type: t,
      places: cur.places.map((p, i) => ({ letter: letter(i + 1), score: p.score })),
      rank: c.rank,
      confidence: ex ? ex.confidence : null,
      cannotSee: ex ? ex.cannotSee.slice(0, 4) : CANNOT_SEE_GENERAL.slice(0, 4),
      extras: !!c.pts,
      countsSource: c.countsSource,
      liveNote: c.liveNote,
      route: c.route,
    }, {
      onRadius: (r) => { state.radius = r; map.setSpot({ lon: c.lon, lat: c.lat, r }); paintSpot(); },
      onClear: clearSelection,
      onZoom: () => map.flyTo(c.lon, c.lat, cur!.res === 9 ? 15.5 : 14, [0, 0]),
      onRoute: (k) => void routeFor(k),
    });
  }

  async function analyse(lon: number, lat: number, rank: number | null, quiet = false) {
    if (!cur) return;
    const my = ++aseq;
    const same = ctx && ctx.lon === lon && ctx.lat === lat;
    sel = { lon, lat, rank };
    map.setSpot({ lon, lat, r: state.radius });
    map.setActivePin(rank);
    ui.top.querySelectorAll("button").forEach((b, i) => (i + 1 === rank ? b.setAttribute("aria-current", "true") : b.removeAttribute("aria-current")));
    if (!same) map.setIso(null);
    ui.hint.hidden = true;
    ui.mapp.classList.add("has-card");
    if (!quiet) { ui.spot.hidden = false; ui.spot.replaceChildren(el("p", "pl-empty", SPOT.loading)); if (!isStacked()) map.reveal(lon, lat, 380); }
    const ok = extrasP ? await extrasP.then(() => true, () => false) : false;
    if (my !== aseq || !cur) return;
    const prev = same ? ctx : null;
    ctx = { lon, lat, rank, pts: prev?.pts ?? (ok ? points : null), countsSource: prev?.countsSource ?? PREPARED, liveNote: prev?.liveNote ?? null, route: prev?.route ?? idleRoute() };
    const spotKey = `${lon},${lat}`;
    if (same && (prev?.countsSource !== PREPARED || livePending === spotKey)) { paintSpot(); return; }
    // live places from Overpass for this spot; our prepared file stays the fallback while it answers and if it fails
    ctx.liveNote = "Provjeravam uživo u OpenStreetMap-u (Overpass), do tada su prikazani pripremljeni podaci.";
    paintSpot();
    livePending = spotKey;
    const t = cur.cfg.business_types[state.type];
    const cats = [...new Set([...Object.keys(t.competitors), "school", "transit"])];
    const live = await livePoints(cfg.categories, cats, lon, lat, 800);
    if (livePending === spotKey) livePending = null;
    if (my !== aseq || !cur || !ctx) return;
    if (live.ok) { ctx.pts = live.data; ctx.countsSource = `${live.source}${live.cached ? " (iz keša)" : ""}, stvarni podaci`; ctx.liveNote = null; }
    else ctx.liveNote = `Uživo iz OpenStreetMap-a se nije javilo, ${live.reason}, pa su prikazani pripremljeni podaci.`;
    paintSpot();
  }

  async function routeFor(costing: Costing) {
    if (!ctx || !cur) return;
    const c = ctx, my = aseq;
    state.costing = costing;
    c.route = { costing, state: "loading", source: API.valhalla };
    paintSpot();
    const t = cur.cfg.business_types[state.type];
    const compCats = Object.keys(t.competitors);
    const pts = c.pts;
    const nearest = pts ? nearestOf(pts, compCats, c.lon, c.lat) : null;
    const [iso, rt] = await Promise.all([isochrone(c.lon, c.lat, costing), nearest ? routeTo([c.lon, c.lat], [nearest.lon, nearest.lat], costing) : Promise.resolve(null)]);
    if (my !== aseq || ctx !== c) return;
    if (!iso.ok && (!rt || !rt.ok)) { c.route = { costing, state: "fail", source: API.valhalla, reason: iso.reason }; paintSpot(); return; }
    const view: RouteView = { costing, state: "ok", source: iso.ok ? `${iso.source}${iso.cached ? " (iz keša)" : ""}` : API.valhalla };
    if (rt && rt.ok && nearest) view.nearest = { name: nearest.name, minutes: rt.data.minutes, km: rt.data.km };
    if (iso.ok) {
      map.setIso(iso.data.fc);
      if (pts) view.inside = { minutes: iso.data.minutes[1], competitors: countInRing(pts, compCats, iso.data.ring), schools: countInRing(pts, ["school"], iso.data.ring), transit: countInRing(pts, ["transit"], iso.data.ring) };
    }
    c.route = view;
    paintSpot();
  }

  // ---------- results list, summary, legend ----------
  function renderTop() {
    if (!cur) return;
    ui.top.replaceChildren();
    if (!state.slug) {
      ui.top.append(el("p", "pl-hint", "Ocjene su relativne unutar opštine, pa je najbolja tri mjesta moguće naći samo kad izaberete opštinu. Kliknite na kartu da analizirate bilo koju tačku."));
      return;
    }
    if (cur.noSignal) {
      ui.top.append(el("p", "pl-hint", cur.scored.length ? "Sa ovim težinama nijedna ćelija nema potražnju veću od konkurencije." : "U ovoj opštini nema upisanih mjesta ni stanovnika u mreži, pa nema šta da se ocijeni."));
      return;
    }
    const t = cur.cfg.business_types[state.type];
    const ol = el("ol", "pl-places");
    cur.places.forEach((p, i) => {
      const b = el("button", "pl-place");
      b.type = "button";
      const near = t.attractors ? Object.keys(t.attractors).map((c) => p.breakdown.attractors.find((a) => a.category === c)?.names[0]).find(Boolean) : undefined;
      b.append(el("span", "pl-rk", letter(i + 1)));
      const sc = el("span", "pl-sc");
      sc.append(el("b", "", String(p.score)), el("small", "", "/100"));
      b.append(sc);
      const info = el("span", "pl-pi");
      info.append(
        el("b", "", near ? `U blizini: ${near}` : `${cur!.muniName}, mjesto ${letter(i + 1)}`),
        el("span", "", `oko ${numText(Math.round(p.breakdown.peopleInCatchment / 10) * 10, 0)} ljudi u krugu, ${p.breakdown.competitors.count === 0 ? "bez upisanih konkurenata" : competitorsText(p.breakdown.competitors.count)}`),
      );
      const bars = el("span", "pl-mini");
      const d = el("i", "d"); d.style.setProperty("--w", String(Math.max(0.03, p.demand)));
      const c = el("i", "c"); c.style.setProperty("--w", String(Math.max(0.03, p.competition)));
      bars.append(d, c);
      info.append(bars);
      b.append(info);
      b.addEventListener("click", () => selectPlace(i + 1));
      const li = el("li");
      li.append(b);
      ol.append(li);
    });
    ui.top.append(ol);
    if (cur.places.length < 3) ui.top.append(el("p", "pl-hint", "Manje od tri mjesta ima dovoljan razmak jedno od drugog."));
    if (sel?.rank) ui.top.querySelectorAll("button")[sel.rank - 1]?.setAttribute("aria-current", "true");
  }

  function renderSummary(_ms: number) {
    if (!cur) return;
    const t = baseType();
    const where = state.slug ? cur.muniName : "Crna Gora";
    ui.sum.replaceChildren(document.createTextNode(`${t.label}, ${where}, ${cellsText(cur.scored.length)}, H3 ${cur.res}`));
    ui.sum.setAttribute("aria-live", "polite");
  }

  function renderLegend() {
    if (!cur) return;
    ui.legend.replaceChildren();
    const view = state.view === "off" ? null : state.view;
    if (!view) { ui.legend.hidden = true; return; }
    ui.legend.hidden = false;
    const head = el("div", "pl-lh");
    head.append(el("b", "", VIEW_LABEL[view]), chip("procjena"));
    const hv = el("span", "mono pl-hv", hoverText);
    head.append(hv);
    const e = cur.edges;
    const fmt = (i: number): string => {
      const lo = i === 0 ? 0 : e[i - 1];
      if (i === 4) return `${numText(lo, 0)}+`;
      return i === 0 ? "0" : numText(lo, 0);
    };
    const ramp = el("ol", "pl-ramp");
    for (let i = 0; i < 5; i++) {
      const li = el("li");
      const sw = el("i"); sw.style.background = RAMP[i]; sw.style.opacity = i === 0 ? "0.7" : "1";
      li.append(sw, el("span", "mono", fmt(i)));
      ramp.append(li);
    }
    ui.legend.append(head, ramp, el("p", "pl-note", VIEW_NOTE[view]));
  }

  // ---------- start ----------
  buildWeights();
  buildLayers();
  showTab("slojevi");
  clearSelection();
  ui.mid.addEventListener("click", () => { const c = map.map.getCenter(); void analyse(c.lng, c.lat, null); });
  renderExplain($("#pl-expl"));
  ui.credit.textContent = map.baseCredit;
  await refresh(true);

  // heavy but optional layers load after the first result is on the screen
  extrasP = map.ready.then(async () => {
    const [p, r] = await Promise.all([loadPoints(), loadRoads()]);
    points = p;
    roads = r;
    map.setPoints(p);
    map.setRoads(r);
    applyPoints();
    ui.panes.slojevi.querySelectorAll<HTMLElement>("[data-cats]").forEach((n) => { if (n.dataset.cats) n.textContent = numText(countOf(n.dataset.cats.split(",")) ?? 0, 0); });
    if (sel) void analyse(sel.lon, sel.lat, sel.rank, true);
  });
  extrasP.catch(() => { ui.panes.slojevi.append(el("p", "pl-hint", "Slojevi mjesta i puteva se nisu učitali.")); });

  if (import.meta.env.DEV && q.has("breakui")) {
    const { worstCase } = await import("./breakui");
    ui.spot.hidden = false;
    ui.mapp.classList.add("has-card");
    worstCase(ui.spot, ui.top, ui.sum);
  }
  void SPOT_RADII;
}

// ---------- DOM templates ----------
function template(cfg: LocationConfig, b: Boundaries, typeKeys: string[]): string {
  const collator = new Intl.Collator("bs");
  const munis = [...b.features].sort((x, y) => collator.compare(x.properties.name, y.properties.name));
  return `
    <div class="pl-pan pl-intro" data-shape="intro">
      <div class="pl-in">
        <h1><span>A đe otvoriti</span> <span class="bl">svoj posao?</span></h1>
        <p class="pl-lead">Izaberite vrstu posla i opštinu, a karta pokazuje gdje je više mušterija, a manje konkurencije.</p>
        <fieldset class="pl-types"><legend class="sr">Vrsta posla</legend>
          ${typeKeys.map((k) => `<label class="opt"><input type="radio" name="pl-type" value="${k}"><span>${cfg.business_types[k].label}</span></label>`).join("")}
        </fieldset>
        <div class="pl-pick">
          <label class="sr" for="pl-muni">Opština</label>
          <select id="pl-muni"><option value="">Cijela Crna Gora</option>${munis.map((f) => `<option value="${f.properties.slug}">${f.properties.name}</option>`).join("")}</select>
          <button class="btn" id="pl-go" type="button">Izračunaj</button>
        </div>
      </div>
    </div>

    <div class="pl-pan pl-mapp" data-shape="map" data-lenis-prevent>
      <div id="pl-map" class="pl-map" role="application" aria-label="Karta Crne Gore, kliknite da analizirate tačku"></div>
      <div class="pl-mtool">
        <div class="pl-search">
          <label class="sr" for="pl-q">Traži adresu ili mjesto u Crnoj Gori</label>
          <input id="pl-q" type="search" placeholder="Traži adresu ili mjesto" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="pl-hits" aria-autocomplete="list">
          <ul id="pl-hits" role="listbox" hidden></ul>
        </div>
        <fieldset class="pl-basesw"><legend class="sr">Podloga karte</legend>
          ${BASES.map((x) => `<label class="opt"><input type="radio" name="pl-base" value="${x.k}"><span>${x.label}</span></label>`).join("")}
        </fieldset>
        <button class="pl-x" id="pl-whole" type="button">Cijela opština</button>
      </div>
      <p id="pl-hint" class="pl-maphint">Kliknite na kartu da analizirate tačku, ili <button class="pl-x" id="pl-mid" type="button">analizirajte sredinu</button>.</p>
      <aside id="pl-spot" class="pl-spotcard" hidden data-lenis-prevent aria-label="Analiza izabrane tačke" aria-live="polite"></aside>
      <div id="pl-legend" class="pl-legend"></div>
      <p id="pl-credit" class="pl-credit mono"></p>
    </div>

    <div class="pl-pan pl-res" data-shape="results">
      <div class="pl-rl" data-lenis-prevent>
        <div class="pl-rh"><h2>Tri najbolja mjesta</h2><p id="pl-sum" class="pl-sum mono" role="status"></p></div>
        <div id="pl-top"></div>
        <details class="pl-how"><summary>Kako smo došli do ocjene</summary><p id="pl-how-t"></p></details>
      </div>
      <div class="pl-rr">
        <div class="pl-tabs" role="tablist" aria-label="Alati ispod karte">
          ${TABS.map((t) => `<button class="pl-tab" role="tab" type="button" data-tab="${t.k}" aria-controls="pl-tp-${t.k}" id="pl-tab-${t.k}">${t.label}</button>`).join("")}
        </div>
        ${TABS.map((t) => `<div class="pl-tp" role="tabpanel" id="pl-tp-${t.k}" aria-labelledby="pl-tab-${t.k}" data-lenis-prevent></div>`).join("")}
      </div>
    </div>

    <div class="pl-pan pl-geo" data-shape="geo" id="pl-geo" data-lenis-prevent></div>`;
}

const MONTHS = ["januara", "februara", "marta", "aprila", "maja", "juna", "jula", "avgusta", "septembra", "oktobra", "novembra", "decembra"];
/** "2026-10-29" to "29. oktobra 2026" */
function dateText(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d}. ${MONTHS[m - 1]} ${y}`;
}

/** Reads the download date of the OpenStreetMap extract from public/data/location/sources.json; falls back to the date we recorded when we prepared the file. */
async function dataDate(): Promise<string> {
  const fallback = "29. oktobra 2026";
  try {
    const r = await fetch(`${import.meta.env.BASE_URL}data/location/sources.json`);
    if (!r.ok) return fallback;
    const j = (await r.json()) as Record<string, unknown>;
    const m = /downloaded (\d{4}-\d{2}-\d{2})/.exec(String(j["points.json"] ?? ""));
    return m ? dateText(m[1]) : fallback;
  } catch {
    return fallback;
  }
}

/** Splits the text of a node into word spans (keeps child elements such as bold text out: the explanation uses plain text only). */
function words(node: HTMLElement): HTMLElement[] {
  const parts = (node.textContent ?? "").split(/(\s+)/);
  node.replaceChildren();
  const out: HTMLElement[] = [];
  for (const part of parts) {
    if (!part) continue;
    if (/^\s+$/.test(part)) { node.append(document.createTextNode(" ")); continue; }
    const w = el("span", "pl-wd", part);
    node.append(w);
    out.push(w);
  }
  return out;
}

/**
 * Scroll-linked reveal, both directions: while a text block moves up the screen its words switch on one after another,
 * and they switch off again when the reader scrolls back up. Only opacity and transform change.
 */
function scrollReveal(root: HTMLElement) {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const items: Array<{ node: HTMLElement; ws: HTMLElement[]; lit: number }> = [];
  const wholes: HTMLElement[] = [];
  root.querySelectorAll<HTMLElement>(".pl-ec p, .pl-ec li").forEach((n) => items.push({ node: n, ws: words(n), lit: 0 }));
  root.querySelectorAll<HTMLElement>(".pl-ec h3, .pl-ec .pl-src tr, .pl-asof").forEach((n) => { n.classList.add("pl-rv"); wholes.push(n); });
  if (reduce) { items.forEach((i) => i.ws.forEach((w) => w.classList.add("on"))); wholes.forEach((n) => n.classList.add("on")); return; }
  let raf = 0;
  const update = () => {
    raf = 0;
    const vh = innerHeight;
    // a block starts to appear when its top is at 92 percent of the screen height and is fully shown by the time it is at 42 percent
    const from = vh * 0.92, span = vh * 0.5;
    for (const it of items) {
      const top = it.node.getBoundingClientRect().top;
      const p = Math.min(1, Math.max(0, (from - top) / span));
      const n = Math.round(p * it.ws.length);
      if (n === it.lit) continue;
      const lo = Math.min(n, it.lit), hi = Math.max(n, it.lit);
      for (let k = lo; k < hi; k++) it.ws[k].classList.toggle("on", n > it.lit);
      it.lit = n;
    }
    for (const n of wholes) n.classList.toggle("on", n.getBoundingClientRect().top < vh * 0.88);
  };
  const ask = () => { if (!raf) raf = requestAnimationFrame(update); };
  addEventListener("scroll", ask, { passive: true });
  addEventListener("resize", ask);
  update();
}

function renderExplain(root: HTMLElement) {
  root.innerHTML = `
    <div class="pl-eh" data-io><h2><span class="ln"><span>Šta stoji</span></span><span class="ln"><span class="bl" style="--d:110ms">iza ocjene.</span></span></h2></div>
    <div class="pl-ec">
      <p class="pl-asof mono dim" id="pl-asof">Podaci od: OpenStreetMap preuzet 29. oktobra 2026, WorldPop 2020.</p>
      ${EXPLAIN_BLOCK.map((b) => `<div><h3>${b.h}</h3><p>${b.p}</p></div>`).join("")}
      <div><h3>Šta ne vidimo, nabrojano</h3><ul class="pl-ns">${CANNOT_SEE_GENERAL.map((t) => `<li>${t}</li>`).join("")}</ul></div>
      <div><h3>Izvori</h3>
        <table class="pl-src"><tbody>${SOURCES.map((s) => `<tr><td>${s.what}</td><td class="mono dim">${s.source}</td><td><span class="chip ${s.label === "stvarni podaci" ? "real" : s.label === "procjena" ? "est" : "demo"}">${s.label}</span></td></tr>`).join("")}</tbody></table>
      </div>
    </div>`;
  void dataDate().then((d) => {
    const n = root.querySelector("#pl-asof");
    if (n) n.textContent = `Podaci od: OpenStreetMap preuzet ${d}, WorldPop 2020.`;
  });
  scrollReveal(root);
}
