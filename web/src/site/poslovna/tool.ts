// Poslovna lokacija: a large map with one column beside it (type, opština, the three places); layers, method and explanation below. Scoring in the browser with analysis/location.ts
// (round 9 method: hard rules, people per existing place, rank inside the opština); a click anywhere on the map
// shows the result of the cell under it with analysis/spot.ts.
import { cellToLatLng } from "h3-js";
import {
  describe as describeCell,
  type FeatureCell, type FeatureSet, type LocationConfig, type Place, type ScoredCell, type TopResult,
} from "../../analysis/location";
import { SPOT_RADII, analyseSpot, countInRing, nearestOf, type PointsData, type SpotRadius, type SpotResult } from "../../analysis/spot";
import {
  BAND_TEXT, CANNOT_SEE_GENERAL, EXPLAIN_BLOCK, LAYER_LABEL, SOURCES, SPOT, VIEW_LABEL, VIEW_NOTE,
  cellsText, confidenceText, excludedText, explainCell, methodText, nearbyText, noGoodText, numText, plural, typicalText, valueText, valueUnit, type ViewKey,
} from "../../explain/location-tool";
import type { Boundaries } from "../../data/extras";
import { COSTING_LABEL, SOURCES as API, google, isochrone, livePoints, routeTo, searchPlaces, type Costing } from "./api";
import { loadConfig, loadFeatures, loadMunicipalities, loadPoints, loadRoads, loadValidation, type Points, type Roads, type Validation } from "./data";
import { isStacked } from "./layout";
import { COLOUR, EXCLUDED_FILL, HexMap, type HexItem, type PointGroup } from "./map";
import { EXCLUDED_BIN, RAMP, SCORE_EDGES, binOf, hexBin, populationEdges } from "./model";
import type { BaseMode } from "./basemap";
import { chip, renderSpot, type Label, type RouteView } from "./spotview";
import { fetchData } from "../../data/fetchData";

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
const HEX_VIEWS: HexView[] = ["score", "value", "people", "off"];
const HEX_LABEL: Record<HexView, string> = { ...VIEW_LABEL, off: "Bez šestouglova" };
const RES_AREA = { 8: "oko 0,7 km² po ćeliji", 9: "oko 0,1 km² po ćeliji" } as const;
const BASES: Array<{ k: BaseMode; label: string }> = [{ k: "streets", label: "Ulice" }, { k: "satellite", label: "Satelit" }, { k: "none", label: "Bez podloge" }];
type TabKey = "slojevi" | "metod";
const TABS: Array<{ k: TabKey; label: string }> = [{ k: "slojevi", label: "Slojevi na karti" }, { k: "metod", label: "Metod i provjera" }];

interface Layers { comp: boolean; schools: boolean; transit: boolean; roads: boolean }
const defaultLayers = (): Layers => ({ comp: true, schools: false, transit: false, roads: true });

interface State {
  type: string;
  slug: string | null;
  pendingType: string;
  pendingSlug: string | null;
  fine: boolean;
  view: HexView;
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
  top: TopResult | null;
  places: Place[];
  muniName: string;
  res: 8 | 9;
  edges: number[];
}

export async function initPoslovnaTool(root: HTMLElement): Promise<void> {
  const [cfg, boundaries, validation] = await Promise.all([loadConfig(), loadMunicipalities(), loadValidation().catch(() => null)]);
  const validationP: Promise<Validation | null> = Promise.resolve(validation);
  /** procjena only when the type beat the population-only baseline in the validation (validation.json), else demo */
  // the presence model is validated per opština at res 9 only; on the whole-country res 8 grid it stays demo
  const statusOf = (k: string): Label => (validation?.types[k]?.status === "procjena" && !(cfg.business_types[k]?.model === "presence" && effectiveRes() === 8) ? "procjena" : "demo");
  const typeKeys = Object.keys(cfg.business_types);
  const q = new URLSearchParams(location.search);
  const slugs = boundaries.features.map((f) => f.properties.slug);
  const type0 = typeKeys.includes(q.get("tip") ?? "") ? q.get("tip")! : "kafic";
  const slug0 = q.has("opstina") ? (slugs.includes(q.get("opstina")!) ? q.get("opstina") : null) : "podgorica";
  const state: State = {
    type: type0, slug: slug0, pendingType: type0, pendingSlug: slug0,
    fine: q.get("mreza") !== "8",
    view: "score",
    layers: defaultLayers(),
    base: "streets",
    radius: 500,
    tab: "slojevi",
    costing: "pedestrian",
  };

  root.innerHTML = template(cfg, boundaries, typeKeys);
  // layers, method and confidence live in the section under the map, so the column beside the map stays short
  const tools = $("#pl-tools");
  tools.innerHTML = toolsTemplate();
  const ui = {
    types: root.querySelectorAll<HTMLInputElement>('input[name="pl-type"]'),
    muni: $<HTMLSelectElement>("#pl-muni", root),
    go: $<HTMLButtonElement>("#pl-go", root),
    sum: $("#pl-sum", root),
    howT: $("#pl-how-t", tools),
    conf: $("#pl-conf", tools),
    top: $("#pl-top", root),
    legend: $("#pl-legend", root),
    credit: $("#pl-credit", root),
    mapEl: $("#pl-map", root),
    whole: $<HTMLButtonElement>("#pl-whole", root),
    bases: root.querySelectorAll<HTMLInputElement>('input[name="pl-base"]'),
    tabs: tools.querySelectorAll<HTMLButtonElement>(".pl-tab"),
    panes: { slojevi: $("#pl-tp-slojevi", tools), metod: $("#pl-tp-metod", tools) } as Record<TabKey, HTMLElement>,
    spot: $("#pl-spot", root),
    hint: $("#pl-hint", root),
    mapp: $(".pl-mapp", root),
    mid: $<HTMLButtonElement>("#pl-mid", root),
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

  // no WebGL2 (old browser, GPU blocked): say so in one plain line instead of MapLibre's English error
  const hasGL2 = (() => { try { return !!document.createElement("canvas").getContext("webgl2"); } catch { return false; } })();
  if (!hasGL2) {
    const p = document.createElement("p");
    p.textContent = "Ovaj pregledač ne prikazuje kartu, pa poslovnu lokaciju ovdje ne možemo pokazati. Otvorite stranicu u novijem pregledaču (Chrome, Firefox, Edge ili Safari).";
    ui.mapEl.replaceChildren(p);
    ui.mapEl.classList.add("no-gl");
    return;
  }
  const map = new HexMap(ui.mapEl, boundaries, {
    onSpot: (lon, lat) => void analyse(lon, lat, null),
    onHover: (h) => {
      hoverText = !h || !cur ? "" : h.r ? h.r : state.view === "people" ? `${VIEW_LABEL.people}: ${numText(h.v, 0)}` : state.view === "value" ? valueText(baseType(), h.v > 0 ? h.v : null) : `${HEX_LABEL[state.view]}: ${h.v}`;
      const n = ui.legend.querySelector(".pl-hv");
      if (n) n.textContent = hoverText;
    },
    onBaseError: () => { ui.credit.textContent = SPOT.basemapDown; },
  });
  if (import.meta.env.DEV) (window as unknown as { __plmap: unknown }).__plmap = map.map;

  const baseType = () => cfg.business_types[state.type];
  const effectiveRes = (): 8 | 9 => (state.slug && state.fine && (baseType().max_res ?? 9) === 9 ? 9 : 8);
  const letter = (rank: number) => String.fromCharCode(64 + rank);
  const pharmacyNote = () => ("pharmacy" in baseType().competitors ? cfg.pharmacy_min_distance.note : null);

  // ---------- controls ----------
  function syncControls() {
    ui.types.forEach((i) => (i.checked = i.value === state.pendingType));
    ui.muni.value = state.pendingSlug ?? "";
    ui.whole.textContent = state.slug ? "Cijela opština" : "Cijela Crna Gora";
    ui.bases.forEach((i) => (i.checked = i.value === state.base));
    const canFine = !!state.slug && (baseType().max_res ?? 9) === 9;
    tools.querySelectorAll<HTMLInputElement>('input[name="pl-res"]').forEach((i) => {
      i.disabled = i.value === "9" && !canFine;
      i.checked = Number(i.value) === effectiveRes();
    });
    const note = tools.querySelector("#pl-resnote");
    if (note) note.textContent = !state.slug ? "Fina mreža traži izbor opštine." : !canFine ? `${baseType().label}: računamo samo krupnu mrežu, jer doseg od ${numText(baseType().reach_m / 1000, 0)} km traži podatke i iz susjednih opština, a krupna mreža pokriva cijelu zemlju.` : "Fina mreža se računa samo za jednu opštinu.";
    tools.querySelectorAll<HTMLInputElement>('input[name="pl-view"]').forEach((i) => (i.checked = i.value === state.view));
    ui.howT.textContent = methodText(baseType());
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

  /** "Metod i provjera": the parameters of the chosen type, its weights, its rules with how many cells each removes here, and the check against reality. */
  async function buildMethod() {
    const t = baseType();
    const box = ui.panes.metod;
    box.replaceChildren();
    const g1 = group(box, "pl-m", "Kako se računa", true);
    const mt = el("div", "pl-mt");
    mt.append(el("p", "", methodText(t)));
    const note = pharmacyNote();
    if (note) mt.append(el("p", "pl-hint", note));
    g1.append(mt);

    const g3 = group(box, "pl-m", "Pravila koja isključuju mjesto", false);
    const counts = new Map<string, number>();
    for (const s of cur?.scored ?? []) for (const id of s.excluded) counts.set(id, (counts.get(id) ?? 0) + 1);
    const ul = el("ul", "pl-mt");
    for (const id of t.rules) {
      const li = el("li");
      li.append(document.createTextNode(cfg.rules[id]?.reason ?? id), el("span", "mono dim", ` ${cur ? cellsText(counts.get(id) ?? 0) : ""} ovdje`));
      ul.append(li);
    }
    if ("pharmacy" in t.competitors) ul.append(el("li", "dim", cfg.pharmacy_min_distance.enabled ? cfg.pharmacy_min_distance.reason : "Minimalna udaljenost od druge apoteke: isključeno, jer pravilo u Crnoj Gori nismo našli."));
    g3.append(ul);

    const v = await validationP;
    const vt = v?.types[state.type] as Record<string, unknown> | undefined;
    if (vt && box.isConnected) {
      const g4 = group(box, "pl-m", "Kako smo provjerili", false);
      const mv = el("div", "pl-mt");
      const hit = Math.round(Number(vt.hit_rate_top20) * 100), base = Math.round(Number(vt.baseline_hit_rate_top20) * 100);
      const p = el("p");
      const bld = Math.round(Number(vt.building_hit_rate_top20) * 100), e2 = Math.round(Number(vt.e2sfca_hit_rate_top20) * 100);
      // opštine the model learned from while this one was held out: all of them minus its block (Podgorica, Tuzi and Zeta go together)
      const blocks = validation?.blocks ?? [];
      const own = blocks.find((b) => b.includes(cur?.muniName ?? ""));
      const learned = own ? `${blocks.flat().length - own.length} ${plural(blocks.flat().length - own.length, "opštini", "opštine", "opština")}` : "ostalim opštinama";
      if (t.model === "presence") p.append(document.createTextNode(`Provjera na ${numText(Number(vt.places), 0)} postojećih mjesta, opštinu po opštinu: model smo učili na ${learned} i gledali da li postojeći lokali izostavljene opštine padaju u njenih najboljih 20 % šestouglova. Model je pogodio u ${hit} % slučajeva, brojanje stanovnika u krugu od 1,6 km u ${base} %, a brojanje ucrtanih zgrada u ${bld} %. ${vt.status === "procjena" ? "Model je pouzdano bolji od oba brojanja, pa rezultat zovemo procjenom" : "Model nije pouzdano bolji od oba brojanja, pa je rezultat demo"}${effectiveRes() === 8 ? ", ali na krupnoj mreži cijele zemlje model nismo provjerili, pa je tu demo. " : ". "}Za poređenje, stanovnici umanjeni za konkurenciju pogađaju u ${e2} %, jer to pravilo namjerno traži mjesta bez lokala. `), chip(statusOf(state.type)) ?? "");
      else p.append(document.createTextNode(`Provjera na ${numText(Number(vt.places), 0)} postojećih mjesta: svako smo izbrisali iz podataka i izračunali njegov šestougao kao da je novo. Model ga je stavio u najboljih 20 % opštine u ${hit} % slučajeva, a obično brojanje stanovnika u krugu od 1,6 km u ${base} %. ${vt.status === "procjena" ? "Model je pouzdano bolji od brojanja, pa rezultat zovemo procjenom. " : "Model nije pouzdano bolji od brojanja, pa je rezultat demo. "}`), chip(statusOf(state.type)) ?? "");
      mv.append(p);
      mv.append(el("p", "pl-hint", t.model === "e2sfca"
        ? "Karta nedostatka namjerno traži krajeve s malo mjesta po stanovniku, pa ne mora pogađati gdje postojeća mjesta već stoje. Mjesta u šestouglu koji pravila isključuju računaju se kao promašaj."
        : "Provjera koristi OpenStreetMap: mjesto koje postoji je preživjelo, ali ne znamo koliko zarađuje."));
      g4.append(mv);
    }
  }

  const countOf = (cats: string[]) => (points ? cats.reduce((s, c) => s + (points!.points[c]?.length ?? 0), 0) : null);

  function buildLayers() {
    const t = baseType();
    const box = ui.panes.slojevi;
    box.replaceChildren();
    const left = group(box, "pl-l", "Šestouglovi i mreža", true);
    const right = group(box, "pl-l", "Mjesta na karti", false);

    left.append(el("h3", "pl-gh", "Šta boji šestouglove"));
    const hv = el("div", "pl-radios");
    for (const v of HEX_VIEWS) {
      const lab = el("label", "pl-chk");
      const inp = el("input"); inp.type = "radio"; inp.name = "pl-view"; inp.value = v; inp.checked = v === state.view;
      inp.addEventListener("change", () => { if (inp.checked) { state.view = v; paintHexes(); } });
      lab.append(inp, el("span", "", HEX_LABEL[v]));
      hv.append(lab);
    }
    left.append(hv);
    left.append(el("h3", "pl-gh", "Gustina mreže"));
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

    const dh = el("div", "pl-dh"); dh.append(el("span", "pl-hint", "OpenStreetMap, broj je mjesta u cijeloj zemlji"));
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
    item("comp", `Postojeći: ${Object.keys(t.competitors).map((c) => (LAYER_LABEL[c] ?? c).toLowerCase()).join(", ")}`, Object.keys(t.competitors), (i) => { i.style.background = COLOUR.ink; i.classList.add("big"); });
    if (!("primary_school" in t.competitors)) item("schools", LAYER_LABEL.school, ["school"], (i) => { i.style.background = COLOUR.green; });
    item("transit", LAYER_LABEL.transit, ["transit"], (i) => { i.classList.add("ring"); i.style.borderColor = COLOUR.sand; });
    item("roads", "Glavni putevi", null, (i) => i.classList.add("line"));
    const sv = group(box, "pl-l", "Servisi uživo", false);
    sv.classList.add("pl-svc");
    const list = el("ul");
    for (const [name, what, ok] of [[API.photon, "pretraga adrese i mjesta", true], [API.overpass, "mjesta oko tačke koju kliknete, i izvan naših fajlova", true], [API.valhalla, "put i izohrone, samo da potvrde izabrano mjesto", true], [API.google, "ključ nije podešen, doći će preko servera", false]] as const) {
      const li = el("li");
      li.append(el("span", "", `${name}: ${what}`), ...(ok ? [] : [el("span", "chip demo", "uskoro")]));
      list.append(li);
    }
    sv.append(list);
  }

  function pointGroups(): PointGroup[] {
    const comp = Object.keys(baseType().competitors);
    const g: PointGroup[] = [];
    if (state.layers.comp) for (const c of comp) g.push({ cat: c, colour: COLOUR.ink, big: true });
    if (state.layers.schools && !comp.includes("primary_school")) g.push({ cat: "school", colour: COLOUR.green, big: false });
    if (state.layers.transit) g.push({ cat: "transit", colour: COLOUR.sand, big: false, ring: true });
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
    if (!r.ok) ui.hits.append(el("li", "pl-hnote", `Pretraga nije uspjela (${r.reason}). Kliknite direktno na kartu.`));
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

  const fitBox = (box: [number, number, number, number]) => map.fitBox(box, isStacked() ? 16 : 40, isStacked() ? 16 : 56);

  function commit() {
    ui.go.classList.remove("dirty");
    const changedType = state.pendingType !== state.type;
    if (!changedType && state.pendingSlug === state.slug) { void refresh(true); return; }
    state.type = state.pendingType;
    state.slug = state.pendingSlug;
    if (changedType) {
      state.layers = defaultLayers();
      buildLayers(); applyPoints(); map.setRoadsVisible(true);
    }
    clearSelection();
    void refresh(true);
  }

  // ---------- computing ----------
  async function refresh(fit: boolean) {
    const my = ++seq;
    syncControls();
    ui.sum.classList.remove("err");
    ui.sum.textContent = "Učitavamo podatke...";
    try {
      const fs = await loadFeatures(effectiveRes(), state.slug);
      if (my !== seq) return;
      cur = { fs, key: fs.res === 9 ? `r9:${state.slug}` : "r8", byId: new Map(fs.cells.map((c) => [c.id, c])), scored: [], byScoredId: new Map(), top: null, places: [], muniName: "", res: fs.res, edges: SCORE_EDGES };
      await map.ready;
      map.focusMunicipality(state.slug);
      await recompute();
      if (fit && my === seq) fitInteresting();
    } catch (e) {
      if (my !== seq) return;
      ui.sum.classList.add("err");
      ui.sum.textContent = e instanceof Error ? e.message : "Podaci se nisu učitali.";
    }
  }

  let rseq = 0;
  async function recompute(): Promise<void> {
    if (!cur) return;
    const my = ++rseq;
    const typeKey = state.type;
    const { fs, key } = cur;
    const muni = state.slug ? fs.slugs.indexOf(state.slug) : -1;
    ui.sum.classList.add("busy");
    ui.sum.textContent = "Računamo...";
    let result: Awaited<ReturnType<typeof scorer.score>>;
    try {
      result = await scorer.score(key, fs, typeKey, cfg, muni, (d, n) => { if (my === rseq) ui.sum.textContent = `Računamo opštinu ${d} od ${n}...`; });
    } catch (e) {
      if (my === rseq) { ui.sum.classList.remove("busy"); ui.sum.classList.add("err"); ui.sum.textContent = e instanceof Error ? e.message : "Račun nije uspio."; }
      return;
    }
    if (!result || my !== rseq || !cur) return;
    ui.sum.classList.remove("busy");
    const { scored, top } = result;
    Object.assign(cur, { scored, top, places: top?.places ?? [], muniName: muni >= 0 ? fs.municipalities[muni] : "Crna Gora", byScoredId: new Map(scored.map((s) => [s.id, s])) });
    paintHexes();
    map.setPins(cur.places.map((p, i) => ({ lon: p.lon, lat: p.lat, rank: i + 1 })), (r) => selectPlace(r));
    renderSummary();
    renderTop();
    void buildMethod();
    if (sel) void analyse(sel.lon, sel.lat, sel.rank && cur.places[sel.rank - 1] ? sel.rank : null, true);
  }

  function reasonOf(s: ScoredCell): string {
    return excludedText(s.excluded, cfg.rules, cfg.pharmacy_min_distance.reason);
  }

  function paintHexes() {
    if (!cur) return;
    const { scored, byId } = cur;
    const view = state.view === "off" ? "score" : state.view;
    const value = (s: ScoredCell): number => (view === "score" ? s.score : view === "value" ? Math.round(s.perPlace ?? 0) : Math.round(byId.get(s.id)?.pop ?? 0));
    const vals = scored.map(value);
    cur.edges = view === "score" ? SCORE_EDGES : populationEdges(scored.filter((s) => view === "people" || !s.excluded.length).map(value));
    const items: HexItem[] = scored.map((s, i) => ({
      id: s.id, v: vals[i],
      b: view === "people" ? binOf(vals[i], cur!.edges) : hexBin(s, vals[i], cur!.edges),
      r: view === "people" || !s.excluded.length ? "" : reasonOf(s),
    }));
    map.setHexes(items);
    map.setHexesVisible(state.view !== "off");
    renderLegend();
  }

  /** Zoom to where the good cells are, unless the opština is small enough to show whole. */
  function fitInteresting() {
    if (!cur) return;
    const whole = map.municipalityBox(state.slug);
    const wide = whole[2] - whole[0];
    const good = cur.scored.filter((s) => !s.excluded.length && s.score >= SCORE_EDGES[2]);
    if (!state.slug || wide < 0.22 || good.length < 3) return fitBox(whole);
    let w = 180, s2 = 90, e = -180, n = -90;
    for (const g of good) {
      const [la, lo] = cellToLatLng(g.id);
      if (lo < w) w = lo; if (lo > e) e = lo; if (la < s2) s2 = la; if (la > n) n = la;
    }
    const padX = Math.max(0.012, (e - w) * 0.25), padY = Math.max(0.01, (n - s2) * 0.25);
    fitBox([w - padX, s2 - padY, e + padX, n + padY]);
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
    if (!s || s.excluded.length) return null;
    return cur.places.find((p) => p.id === id) ?? describeCell(s, cur.fs, cfg, state.type);
  }

  const PREPARED = "OpenStreetMap, pripremljeni fajl od 29. oktobra 2026";
  interface SpotCtx { lon: number; lat: number; rank: number | null; pts: PointsData | null; countsSource: string; liveNote: string | null; route: RouteView }
  let ctx: SpotCtx | null = null;
  let livePending: string | null = null;
  const idleRoute = (): RouteView => ({ costing: state.costing, state: "idle", source: API.valhalla });

  function paintSpot() {
    if (!cur || !ctx) return;
    const c = ctx;
    const t = baseType();
    const res: SpotResult = analyseSpot({ fs: cur.fs, byId: cur.byId, type: t, points: c.pts, roads: roads, lon: c.lon, lat: c.lat, radius: state.radius, scored: cur.byScoredId });
    const place = placeFor(res.cellId);
    const muniName = res.muni !== null ? cur.fs.municipalities[res.muni] : "";
    const sc = cur.byScoredId.get(res.cellId);
    const ex = place ? explainCell(place, state.type, t, muniName, c.rank, cur.top?.typical ?? null) : null;
    ui.spot.hidden = false;
    renderSpot(ui.spot, {
      title: c.rank ? `Mjesto ${letter(c.rank)}` : "Izabrana tačka",
      muniName,
      result: res,
      type: t,
      places: cur.places.map((p, i) => ({ letter: letter(i + 1), score: p.score })),
      rank: c.rank,
      explanation: ex,
      status: statusOf(state.type),
      excludedText: sc ? reasonOf(sc) : "",
      note: pharmacyNote(),
      cannotSee: ex ? ex.cannotSee : CANNOT_SEE_GENERAL,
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
    const t = baseType();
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
    const compCats = Object.keys(baseType().competitors);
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
  function nearName(id: string): string | null {
    if (!cur) return null;
    const n = cur.fs.names[id];
    if (!n) return null;
    for (const k of ["attraction", "workplace", "university", "school", "supermarket", "clinic", "transit"]) if (n[k]?.[0]) return n[k][0];
    return Object.values(n).find((x) => x.length)?.[0] ?? null;
  }

  function renderTop() {
    if (!cur) return;
    ui.top.replaceChildren();
    ui.conf.textContent = "";
    const t = baseType();
    if (!state.slug) {
      ui.top.append(el("p", "pl-hint", "Rang se računa unutar svake opštine posebno, a tri najbolja mjesta tražimo kad izaberete opštinu. Kliknite na kartu da vidite bilo koju tačku."));
      return;
    }
    const top = cur.top;
    const conf = top ? confidenceText(t, top.confidence, top.share) : "";
    ui.conf.textContent = conf;
    if (!top || top.noGood) {
      ui.top.append(el("p", "pl-hint", noGoodText(t.label, cur.muniName, top?.confidence === "iskljuceno" ? conf : null)));
      return;
    }
    // one message per type: what is typical here, then the three places with their plain unit
    const msg = el("p", "pl-lead2");
    msg.append(document.createTextNode(`${typicalText(t, top.typical, cur.muniName)} `), chip(statusOf(state.type)) ?? "");
    ui.top.append(msg);
    const ol = el("ol", "pl-places");
    cur.places.forEach((p, i) => {
      const b = el("button", "pl-place");
      b.type = "button";
      b.append(el("span", "pl-rk", letter(i + 1)));
      const sc = el("span", "pl-sc");
      sc.append(el("b", "", String(p.score)), el("small", "", "rang"));
      b.append(sc);
      const info = el("span", "pl-pi");
      const near = nearName(p.id);
      info.append(
        el("b", "", near ? `U blizini: ${near}` : `${cur!.muniName}, mjesto ${letter(i + 1)}`),
        el("span", "", t.model === "presence" ? nearbyText(t, p.breakdown.competitors.count) : valueText(t, p.perPlace)),
      );
      const bars = el("span", "pl-mini");
      const d = el("i", "d"); d.style.setProperty("--w", String(Math.max(0.03, Math.min(1, p.score / 100))));
      bars.append(d);
      bars.title = BAND_TEXT[p.breakdown.band];
      info.append(bars);
      b.append(info);
      b.addEventListener("click", () => selectPlace(i + 1));
      const li = el("li");
      li.append(b);
      ol.append(li);
    });
    ui.top.append(ol);
    ui.top.append(el("p", "pl-hint", "Rang od 0 do 100 je mjesto u opštini: 90 i više je 10 % najboljih šestouglova."));
    if (cur.places.length < 3) ui.top.append(el("p", "pl-hint", "Manje od tri mjesta ima dovoljno ljudi u dosegu i dovoljan razmak jedno od drugog."));
    if (sel?.rank) ui.top.querySelectorAll("button")[sel.rank - 1]?.setAttribute("aria-current", "true");
  }

  function renderSummary() {
    if (!cur) return;
    const t = baseType();
    const where = state.slug ? cur.muniName : "Crna Gora";
    const ex = cur.scored.filter((s) => s.excluded.length).length;
    ui.sum.replaceChildren(document.createTextNode(`${t.label}, ${where}, ${cellsText(cur.scored.length)}, od toga ${numText(ex, 0)} isključeno pravilima, H3 ${cur.res}`));
    ui.sum.setAttribute("aria-live", "polite");
  }

  function renderLegend() {
    if (!cur) return;
    ui.legend.replaceChildren();
    const view = state.view === "off" ? null : state.view;
    if (!view) { ui.legend.hidden = true; return; }
    ui.legend.hidden = false;
    const head = el("div", "pl-lh");
    head.append(el("b", "", view === "value" ? `${VIEW_LABEL.value}: ${valueUnit(baseType())}` : VIEW_LABEL[view]), chip(view === "people" ? "procjena" : statusOf(state.type)) ?? "");
    head.append(el("span", "mono pl-hv", hoverText));
    const e = cur.edges;
    const fmt = (i: number): string => (i === 0 ? "0" : i === 4 ? `${numText(e[3], 0)}+` : numText(e[i - 1], 0));
    const ramp = el("ol", "pl-ramp");
    for (let i = 0; i < 5; i++) {
      const li = el("li");
      const sw = el("i"); sw.style.background = RAMP[i]; sw.style.opacity = i === 0 ? "0.7" : "1";
      li.append(sw, el("span", "mono", fmt(i)));
      ramp.append(li);
    }
    if (view !== "people") {
      const li = el("li");
      const sw = el("i"); sw.style.background = EXCLUDED_FILL;
      li.append(sw, el("span", "mono", "isključeno"));
      ramp.append(li);
    }
    ui.legend.append(head, ramp, el("p", "pl-note", VIEW_NOTE[view]));
    void EXCLUDED_BIN;
  }

  // ---------- start ----------
  buildLayers();
  showTab("slojevi");
  clearSelection();
  ui.mid.addEventListener("click", () => { const c = map.map.getCenter(); void analyse(c.lng, c.lat, null); });
  renderExplain($("#pl-expl"), validationP);
  ui.credit.textContent = map.baseCredit;
  // the legend sits right above the credit line, whose height changes with the base map and wraps to two lines on phones
  // the map hint sits under the toolbar, which wraps to more rows on narrow screens
  const mtool = ui.mapp.querySelector<HTMLElement>(".pl-mtool");
  if (mtool) new ResizeObserver(() => ui.mapp.style.setProperty("--mth", `${Math.ceil(mtool.offsetHeight)}px`)).observe(mtool);
  new ResizeObserver(() => ui.mapp.style.setProperty("--ch", `${Math.ceil(ui.credit.offsetHeight) + 6}px`)).observe(ui.credit);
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
    <div class="pl-pan pl-mapp" data-shape="map" data-lenis-prevent>
      <div id="pl-map" class="pl-map" role="application" aria-label="Karta Crne Gore, kliknite da analizirate tačku"></div>
      <div class="pl-mtool">
        <div class="pl-search">
          <label class="sr" for="pl-q">Traži adresu ili mjesto u Crnoj Gori</label>
          <input id="pl-q" type="search" placeholder="Traži adresu ili mjesto" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="pl-hits" aria-autocomplete="list">
          <ul id="pl-hits" role="listbox" data-lenis-prevent hidden></ul>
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

    <div class="pl-col">
    <div class="pl-pan pl-intro" data-shape="intro">
      <div class="pl-in">
        <h1><span>A đe otvoriti</span> <span class="bl">svoj posao?</span></h1>
        <p class="pl-lead">Izaberite vrstu posla i opštinu, a karta pokaže koja mjesta tamo najbolje odgovaraju.</p>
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

    <div class="pl-pan pl-res" data-shape="results">
      <div class="pl-rl" data-lenis-prevent>
        <div class="pl-rh"><h2>Tri najbolja mjesta</h2><p id="pl-sum" class="pl-sum mono" role="status"></p></div>
        <div id="pl-top"></div>
        <a class="pl-more" href="#pl-tools">Slojevi, metod i pouzdanost ispod karte</a>
      </div>
    </div>
    </div>`;
}

/** The section under the map: confidence and method of the chosen type, then the layer and method tabs. */
function toolsTemplate(): string {
  return `
    <div class="pl-th">
      <h2>Slojevi i metod</h2>
      <p id="pl-conf" class="pl-conf" aria-live="polite"></p>
      <details class="pl-how"><summary>Kako smo došli do ranga</summary><p id="pl-how-t"></p></details>
    </div>
    <div class="pl-rr">
      <div class="pl-tabs" role="tablist" aria-label="Slojevi i metod">
        ${TABS.map((t) => `<button class="pl-tab" role="tab" type="button" data-tab="${t.k}" aria-controls="pl-tp-${t.k}" id="pl-tab-${t.k}">${t.label}</button>`).join("")}
      </div>
      ${TABS.map((t) => `<div class="pl-tp" role="tabpanel" id="pl-tp-${t.k}" aria-labelledby="pl-tab-${t.k}"></div>`).join("")}
    </div>`;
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
    const r = await fetchData(`${import.meta.env.BASE_URL}data/location/sources.json`);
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

/** One sentence per type with the leave-one-out result against the population baseline, for the "Kako smo provjerili" block. */
function checkText(v: Validation | null): string {
  if (!v) return "Provjera na postojećim mjestima se nije učitala.";
  const parts: string[] = [];
  for (const [k, label] of [["apoteka", "apoteke"], ["posta", "pošte"], ["skola", "škole"], ["kafic", "kafići"], ["restoran", "restorani"], ["market", "marketi"]] as const) {
    const t = v.types[k];
    if (t) parts.push(`${label} ${Math.round(Number(t.hit_rate_top20) * 100)} % prema ${Math.round(Number(t.baseline_hit_rate_top20) * 100)} %`);
  }
  return `Za apoteku, poštu i školu svako postojeće mjesto smo izbrisali iz podataka i izračunali njegov šestougao kao da je novo; za kafić, restoran i market model smo učili na ostalim opštinama i provjeravali ga na izostavljenoj. Gledali smo da li mjesto pada u najboljih 20 % svoje opštine. Model prema običnom brojanju stanovnika u krugu od 1,6 km: ${parts.join(", ")}. Kafić, restoran i market moraju pouzdano pobijediti i brojanje stanovnika i brojanje ucrtanih zgrada, inače ostaju demo.`;
}

function renderExplain(root: HTMLElement, validationP: Promise<Validation | null>) {
  root.innerHTML = `
    <div class="pl-eh" data-io><h2><span class="ln"><span>Šta stoji</span></span><span class="ln"><span class="bl" style="--d:110ms">iza ranga.</span></span></h2></div>
    <div class="pl-ec walk">
      <p class="pl-asof mono dim walk-b" data-io id="pl-asof">Podaci od: OpenStreetMap preuzet 29. oktobra 2026, popis 2023 (MONSTAT), GHSL 2020.</p>
      ${EXPLAIN_BLOCK.map((b) => `<div class="walk-b" data-io><h3>${b.h}</h3><p>${b.p}</p></div>`).join("")}
      <div class="walk-b" data-io><h3>Kako smo provjerili</h3><p id="pl-check">Učitavamo provjeru...</p></div>
      <div class="walk-b" data-io><h3>Šta ne vidimo, nabrojano</h3><ul class="pl-ns">${CANNOT_SEE_GENERAL.map((t) => `<li>${t}</li>`).join("")}</ul></div>
      <div class="walk-b walk-w" data-io><h3>Izvori</h3>
        <table class="pl-src"><tbody>${SOURCES.map((s) => `<tr><td>${s.what}</td><td class="mono dim">${s.source}</td><td>${s.label === "demo" ? `<span class="chip demo">demo</span>` : ""}</td></tr>`).join("")}</tbody></table>
      </div>
    </div>`;
  void dataDate().then((d) => {
    const n = root.querySelector("#pl-asof");
    if (n) n.textContent = `Podaci od: OpenStreetMap preuzet ${d}, popis 2023 (MONSTAT), GHSL 2020.`;
  });
  // the check text arrives before the reveal splits words, so it is set synchronously when ready, else replaced once
  const check = root.querySelector<HTMLElement>("#pl-check")!;
  void validationP.then((v) => { check.textContent = checkText(v); scrollReveal(root); });
}
