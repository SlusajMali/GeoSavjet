// The Solarni tool: builds the controls, runs the model on every change, draws the map, the panels of the composition and the detail cards.
// All user-facing text is Bosnian (Latin, ijekavica). Numbers carry a label: stvarni podaci, procjena or demo.
import { latLngToCell } from "h3-js";
import { aspectName, decodeYield, isCandidate, type SolarSite } from "../../analysis/solar";
import { clampRoof, parseTariff, roofEnergy, roofSavingsEur } from "../../analysis/roof";
import { explainModelAccuracy, explainSite } from "../../explain/solar";
import { initGeo } from "../geo";
import type { Shell } from "../shell";
import { type BaseMode, BASE_CREDIT, DEFAULT_BASE } from "./basemap";
import { searchPlace, pvgisCalc, pvgisOptimal, pvgisRetry, weatherNow, type PvgisResult, type PvgisOptimal, type Weather } from "./api";

const PV_DOWN = "PVGIS se trenutno ne javlja, pa ne računamo procjenu.";
import { animateSun, monthlySvg, monthsMiniSvg, ringSvg, sunPathSvg, validationMiniSvg, validationSvg } from "./charts";
import { loadTerrain, loadYieldBytes, type SolarData, type TerrainPlanes } from "./data";
import { buildIcon, iconSvg } from "./icon";
import { SolarMap, defaultOverlays, type Overlays } from "./map";
import { LitWave, footprint, hexRings, litBytes, litPicture, rasterizeRings, ringsOfGeo, type LitInputs } from "./lit";
import {
  COUNTRY_MIN_GAP_M,
  REASON_TEXT,
  defaultConstraints,
  evaluateAll,
  haversineM,
  pickTop,
  pointInPolys,
  polysFromGeoJSON,
  restrictCell,
  toPicked,
  type Constraints,
  type CoverKey,
  type Evaluation,
  type PickedSite,
  type Reason,
  type ScoredCell,
} from "./model";
import { SLOPE_DOMAIN, YIELD_DOMAIN, rampCss } from "./ramp";
import { COVER_COLORS, buildCoverImage, buildSlopeImage, buildYieldImage, gridIndex } from "./yieldRaster";
import { fetchData } from "../../data/fetchData";
import { kakoZnamo } from "../../ui/kakoznamo";

/** Wider check on 60 independent PVGIS points (docs/reports/validation-2026-11.md section 2.1, racun.html). Update together. */
const INDEPENDENT_CHECK = "Na svih 60 nezavisnih tačaka 3,9 %, najviše 11,2 % na planinama.";
const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const thou = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
/** "šestougao / šestougla / šestouglova" for a count (nominative). */
const hexNom = (n: number) => (n % 10 === 1 && n % 100 !== 11 ? "šestougao" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? "šestougla" : "šestouglova");
/** Same after "od": genitive singular after a number ending in 1 (31 šestougla), else plural. */
const hexGen = (n: number) => (n % 10 === 1 && n % 100 !== 11 ? "šestougla" : "šestouglova");
const dec = (n: number, d = 1) => n.toFixed(d).replace(".", ",");
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

const COMPASS: Array<{ i: number; t: string; name: string }> = [
  { i: 7, t: "SZ", name: "sjeverozapad" }, { i: 0, t: "S", name: "sjever" }, { i: 1, t: "SI", name: "sjeveroistok" },
  { i: 6, t: "Z", name: "zapad" }, { i: -1, t: "", name: "" }, { i: 2, t: "I", name: "istok" },
  { i: 5, t: "JZ", name: "jugozapad" }, { i: 4, t: "J", name: "jug" }, { i: 3, t: "JI", name: "jugoistok" },
];

const COVERS: Array<{ k: CoverKey; t: string }> = [
  { k: "bare", t: "Gola zemlja" },
  { k: "grass", t: "Travnjak" },
  { k: "shrub", t: "Šiblje i makija" },
  { k: "crop", t: "Obradivo" },
];

/** ESA WorldCover classes as the click read-out names them. */
const WORLDCOVER: Record<number, string> = {
  10: "šuma", 20: "šiblje i makija", 30: "travnjak", 40: "obradivo zemljište", 50: "izgrađeno", 60: "gola zemlja",
  70: "snijeg i led", 80: "voda", 90: "vlažno područje", 100: "mahovina i lišajevi",
};

const FACTOR_LABEL: Record<keyof SolarSite["factors"], string> = {
  yield: "Proizvodnja",
  terrain: "Teren, nagib i strana",
  landcover: "Vrsta zemljišta",
  road: "Blizina puta",
  grid: "Blizina mreže",
  settlement: "Udaljenost od naselja",
  size: "Veličina",
};

interface SliderDef {
  id: string;
  label: string;
  min: number;
  max: number;
  step: number;
  /** shown in the notched block next to the title; the rest live in the "Svi uslovi" drawer */
  quick: boolean;
  read(k: Constraints): number;
  write(k: Constraints, v: number): void;
  show(v: number): string;
  hint?: string;
}

const km = (v: number) => (v >= 1000 ? `${dec(v / 1000)} km` : `${v} m`);

const SLIDERS: SliderDef[] = [
  { id: "slope", label: "Najveći nagib", min: 0, max: 15, step: 1, quick: true, read: (k) => k.maxSlopeDeg, write: (k, v) => (k.maxSlopeDeg = v), show: (v) => `${v}°` },
  { id: "area", label: "Najmanja površina", min: 3, max: 60, step: 1, quick: true, read: (k) => k.minHa, write: (k, v) => (k.minHa = v), show: (v) => `${v} ha` },
  { id: "yield", label: "Najmanji prinos", min: 1000, max: 1450, step: 10, quick: false, read: (k) => k.minYield, write: (k, v) => (k.minYield = v), show: (v) => `${thou(v)} kWh po kWp`, hint: "Procjena modela za panel nagnut 30° prema jugu." },
  { id: "grid", label: "Najdalji dalekovod", min: 250, max: 16500, step: 250, quick: true, read: (k) => k.maxGridM ?? 16500, write: (k, v) => (k.maxGridM = v >= 16500 ? null : v), show: (v) => (v >= 16500 ? "bez ograničenja" : km(v)), hint: "Računamo samo dalekovode od 35 kV naviše i trafostanice, ne i vodove za domaćinstva. Vazdušna udaljenost, ne po putu. Vidimo upisane vodove, ne i slobodnu snagu." },
  { id: "elev", label: "Najveća nadmorska visina", min: 0, max: 1800, step: 50, quick: false, read: (k) => k.maxElevM, write: (k, v) => (k.maxElevM = v), show: (v) => `${thou(v)} m` },
  { id: "road", label: "Najdalji put", min: 100, max: 6500, step: 100, quick: false, read: (k) => k.maxRoadM ?? 6500, write: (k, v) => (k.maxRoadM = v >= 6500 ? null : v), show: (v) => (v >= 6500 ? "bez ograničenja" : km(v)), hint: "Vazdušna udaljenost, ne po putu." },
];

function sliderHtml(d: SliderDef, k: Constraints): string {
  const v = d.read(k);
  return `<label class="sl" for="sl-${d.id}"><span class="sl-t">${d.label}</span><output id="out-${d.id}" class="mono">${d.show(v)}</output>
    <input id="sl-${d.id}" type="range" min="${d.min}" max="${d.max}" step="${d.step}" value="${v}" style="--p:${((v - d.min) / (d.max - d.min)) * 100}%">
    ${d.hint ? `<small>${d.hint}</small>` : ""}</label>`;
}

/** The map layers a user can switch on, with the honest label of each. */
const LAYER_ROWS: Array<{ key: keyof Overlays; t: string; note: string }> = [
  { key: "yield", t: "Prinos, ćelije od 100 m", note: "Model prinosa, prozirno preko podloge" },
  { key: "lit", t: "Ćelije koje ispunjavaju uslove", note: "Nagib, visina i zemljište iz stvarnih slojeva, prinos iz modela" },
  { key: "borders", t: "Granice opština", note: "OpenStreetMap" },
  { key: "cover", t: "Vrsta zemljišta", note: "ESA WorldCover 10 m, prikazano na 100 m" },
  { key: "slope", t: "Nagib terena", note: "Copernicus DEM, svjetlije je strmije" },
  { key: "buildings", t: "Zgrade", note: "OSM, vide se pri većem zumu" },
  { key: "protectedAreas", t: "Zaštićena područja", note: "OSM, Natura 2000 uglavnom nedostaje" },
  { key: "grid", t: "Dalekovodi od 35 kV i trafostanice", note: "OSM, upisani vodovi bez slobodne snage" },
  { key: "hexes", t: "Mreža analize, obrisi", note: "H3 šestouglovi od oko 74 ha, samo obrisi" },
];

/** Numbers that count up once when their panel is drawn. Skipped under reduced motion or when the value did not change. */
function countUp(root: HTMLElement): void {
  root.querySelectorAll<HTMLElement>("[data-n]").forEach((el) => {
    const to = Number(el.dataset.n);
    const prev = el.dataset.shown;
    el.dataset.shown = String(to);
    if (reduced() || !Number.isFinite(to) || prev === String(to)) return;
    const from = prev ? Number(prev) : 0;
    const t0 = performance.now(), ms = 800;
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / ms);
      el.textContent = thou(from + (to - from) * (1 - Math.pow(1 - t, 4)));
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

const MONTHS = ["januara", "februara", "marta", "aprila", "maja", "juna", "jula", "avgusta", "septembra", "oktobra", "novembra", "decembra"];

/** "Podaci od" line: date comes from the Last-Modified header of our own data file, so it needs no hand-edited number. */
async function showDataDate(): Promise<void> {
  const el = document.getElementById("datadate");
  if (!el) return;
  let when = "";
  try {
    const r = await fetchData("/data/solar/layers_sources.json", { method: "HEAD" });
    const lm = r.headers.get("last-modified");
    const d = lm ? new Date(lm) : null;
    if (d && !isNaN(d.getTime())) when = `${d.getDate()}. ${MONTHS[d.getMonth()]} ${d.getFullYear()}.`;
  } catch {
    /* header unavailable: say so below */
  }
  el.innerHTML = `<b>Podaci od: ${when || "datum nije dostupan"}</b> Slojevi terena dolaze iz Copernicus DEM 30 m. PVGIS daje dugogodišnje prosjeke (klimatske normale), pa to nije vrijeme od jučer, a očitanje uživo je izračun za tu tačku.`;
}

/** `onRoof`: the page's roof calculator replaces the old "Moj krov" mode; its button hands back to it (vol3). */
export function initSolarTool(data: SolarData, _shell?: Shell, opts?: { onRoof(): void }): void {
  const { fs, cfg } = data;
  const k = defaultConstraints();
  const names = fs.municipalities;
  const candidateIds = fs.cells.filter((c) => isCandidate(c, cfg)).map((c) => c.id);
  const byId = new Map(fs.cells.map((c) => [c.id, c]));
  const protPolys = polysFromGeoJSON(data.protectedGeo as never);
  const icon = buildIcon(data.boundaries);
  initGeo();

  // ---- sun path (explanation block) and GEO teaser ----
  $("sunpath").innerHTML = sunPathSvg(42.8);
  animateSun($("sunpath").querySelector("svg")!);

  // ---- controls: quick sliders next to the title, the rest in the drawer ----
  const order = names.map((n, i) => ({ n, i })).sort((a, b) => a.n.localeCompare(b.n, "bs"));
  $("controls").innerHTML = `
    <label class="field fcol"><span>Opština</span>
      <select id="muni"><option value="">Cijela Crna Gora</option>${order.map((o) => `<option value="${o.i}">${esc(o.n)}</option>`).join("")}</select></label>
    <div class="sls">${SLIDERS.filter((d) => d.quick).map((d) => sliderHtml(d, k)).join("")}</div>
    <div class="actions"><button type="button" class="btn" id="more" aria-expanded="false" aria-controls="drawer">Svi uslovi</button><button type="button" class="btn ghost" id="reset">Početne vrijednosti</button></div>`;
  const coverBtns = COVERS.map((c) => `<button type="button" class="tg" data-cover="${c.k}" aria-pressed="${k.covers[c.k]}">${c.t}</button>`).join("");
  const compass = COMPASS.map((c) =>
    c.i < 0
      ? `<span class="cc" aria-hidden="true">+</span>`
      : `<button type="button" class="tg" data-aspect="${c.i}" aria-pressed="true" aria-label="${c.name}" title="${c.name}">${c.t}</button>`,
  ).join("");
  $("drawer-body").innerHTML = `
    <div class="field"><span>Vrsta mjesta</span>
      <div class="seg" role="group" aria-label="Vrsta mjesta">
        <button type="button" class="tg" aria-pressed="true">Zemljište, polje</button>
        <button type="button" class="tg" disabled title="Krovovi traže drugi model i podatke o zgradama">Krov, uskoro</button>
      </div></div>
    ${SLIDERS.filter((d) => !d.quick).map((d) => sliderHtml(d, k)).join("")}
    <div class="field"><span>Strane terena</span>
      <div class="compass" role="group" aria-label="Dozvoljene strane terena">${compass}</div>
      <small>Teren blaži od 3° prolazi bez obzira na stranu. Za panele je najbolja južna strana.</small></div>
    <div class="field"><span>Vrste pokrivača, izvor ESA WorldCover</span><div class="tgs" role="group" aria-label="Dozvoljene vrste zemljišta">${coverBtns}</div>
      <small>Pogodna površina se računa samo na odabranim vrstama.</small></div>
    <button type="button" class="tg wide" id="prot" aria-pressed="true">Isključi zaštićena područja iz OSM-a</button>
    <small>Sloj je djelimičan, a provjera uzima centar šestougla.</small>`;

  // ---- map chrome ----
  $("viewsw").innerHTML = `<button type="button" class="tg" data-ov="yield" aria-pressed="true">Prinos</button>
    <button type="button" class="tg" data-ov="lit" aria-pressed="false" hidden>Pogodne ćelije</button>`;
  $("basesw").innerHTML = `<button type="button" class="tg" data-base="dark" aria-pressed="${DEFAULT_BASE === "dark"}">Karta</button><button type="button" class="tg" data-base="sat" aria-pressed="${DEFAULT_BASE === "sat"}">Satelit</button>`;
  const overlays = defaultOverlays();
  overlays.lit = false; // the ground-plant cells belong to the ground view, the roof view starts clean
  const layerHtml = () =>
    `<h3>Slojevi na karti</h3>` +
    LAYER_ROWS.map(
      (r) => `<button type="button" class="lr" data-ov="${r.key}" aria-pressed="${overlays[r.key]}" title="${r.note}"><span class="sw" aria-hidden="true"></span><span class="lr-t">${r.t}</span></button>`,
    ).join("");
  $("layers").innerHTML = layerHtml();

  const map = new SolarMap($("map"), data, {
    onPoint: (lon, lat) => pointAt(lon, lat),
    onHoverMuni: (slug) => {
      hoverMuni = slug === null ? null : data.slugs.indexOf(slug);
      if (hoverMuni === -1) hoverMuni = null;
      renderPlaces();
    },
    onBaseFail: () => note("Podloga karte se nije učitala, a naši slojevi rade dalje.", 9000),
  });
  new ResizeObserver(() => map.resize()).observe($("map"));
  void map.setOverlays(overlays);

  const muniEl = $<HTMLSelectElement>("muni");
  let ev: Evaluation = { matching: [], failed: new Map() };
  let top: PickedSite[] = [];
  let scored = new Map<string, ScoredCell>();
  let selectedId: string | null = null;
  let userPicked = false;
  let monthManual = false;
  let hoverMuni: number | null = null;
  let raf = 0;
  let baseMode: BaseMode = DEFAULT_BASE;
  let yieldBytes: Uint8Array | null = null;
  let terrain: Promise<TerrainPlanes> | null = null;
  let noteTimer = 0;
  let mode: "roof" | "ground" = "roof";

  function note(text: string, ms = 0): void {
    const el = $("mapnote");
    el.hidden = false;
    el.textContent = text;
    clearTimeout(noteTimer);
    if (ms) noteTimer = window.setTimeout(() => (el.hidden = true), ms);
  }
  const noteOff = () => ($("mapnote").hidden = true);
  const ensureTerrain = () => (terrain ??= loadTerrain(data.rasterMeta));

  // ---- legend ----
  const legend = () => {
    const [lo, hi] = YIELD_DOMAIN;
    const yieldPart = overlays.yield
      ? `<div class="lg-t">Prinos po ćeliji od 100 m, kWh po kWp, procjena</div>
      <div class="lg-bar" style="background:linear-gradient(90deg,${rampCss()})"></div>
      <div class="lg-l mono"><span>${thou(lo)} ili manje</span><span>${thou(hi)} ili više</span></div>`
      : "";
    const litPart = overlays.lit ? `<p class="lg-f">Svijetle ćelije ispunjavaju vaše uslove za teren, zemljište i prinos. Panel nagnut 30° prema jugu.</p>` : "";
    const cover = overlays.cover
      ? `<div class="lg-t lg-s">Vrsta zemljišta, ESA WorldCover, stvarni podaci</div><ul class="lg-sw">${COVER_COLORS.map(([, n, c]) => `<li><i style="background:rgb(${c.join(",")})"></i>${n}</li>`).join("")}</ul>`
      : "";
    const slope = overlays.slope
      ? `<div class="lg-t lg-s">Nagib terena, stvarni podaci</div><div class="lg-bar lg-slope"></div><div class="lg-l mono"><span>${SLOPE_DOMAIN[0]}°</span><span>${SLOPE_DOMAIN[1]}° ili više</span></div>`
      : "";
    $("legend").innerHTML = `${yieldPart}${litPart}${cover}${slope}` || `<div class="lg-t">Nijedan sloj podataka nije uključen</div>`;
  };
  legend();

  // ---- compute and draw ----
  function recompute(): void {
    ev = evaluateAll(fs, cfg, k, data.protectedIds);
    top = pickTop(ev, fs, cfg, data.protectedIds, 3, k.muni === null);
    scored = new Map(ev.matching.map((s) => [s.cell.id, s]));
    if (!selectedId || (!scored.has(selectedId) && !ev.failed.has(selectedId))) selectedId = top[0]?.id ?? null;
    else if (!scored.has(selectedId) && !userPicked) selectedId = top[0]?.id ?? null;
    void map.setTop(mode === "ground" ? top : [], (id) => pick(id, "marker"));
    renderAll();
    scheduleLit();
  }

  // ---- the lit cells: real 100 m cells that pass the conditions, drawn as a canvas layer with a wave from the chosen spot ----
  const wave = new LitWave((on) => map.litPlay(on));
  let litLoading: Promise<LitInputs> | null = null;
  let litCur: Uint8Array | null = null;
  let litHa = 0;
  let litSeq = 0;
  let litTimer = 0;
  let litAdded = false;
  let sweepFrom: [number, number] | null = null;
  const ensureLitInputs = (): Promise<LitInputs> =>
    (litLoading ??= (async () => {
      const [yb, tr] = await Promise.all([yieldBytes ? Promise.resolve(yieldBytes) : loadYieldBytes(data.rasterMeta), ensureTerrain()]);
      yieldBytes ??= yb;
      return { yieldBytes: yb, terrain: tr, meta: data.rasterMeta, protMask: rasterizeRings(ringsOfGeo(data.protectedGeo), data.rasterMeta) };
    })().catch((err) => { litLoading = null; throw err; })); // a failed load can be retried
  const scheduleLit = () => {
    clearTimeout(litTimer);
    if (mode !== "ground") return;
    litTimer = window.setTimeout(() => void updateLit(), 170);
  };
  async function updateLit(): Promise<void> {
    const seq = ++litSeq;
    try {
      const inp = await ensureLitInputs();
      const hexMask = rasterizeRings(hexRings(ev.matching.map((m) => m.cell.id)), data.rasterMeta);
      const bytes = litBytes(inp, k, hexMask, k.minYield);
      const pic = await litPicture(bytes, data.rasterMeta);
      if (seq !== litSeq) return;
      litCur = bytes;
      let n = 0;
      for (let i = 0; i < bytes.length; i++) if (bytes[i] !== 255) n++;
      litHa = n; // one 100 m cell is one hectare
      wave.size(pic);
      if (!litAdded) {
        litAdded = true;
        await map.setLitCanvas(wave.canvas, pic.grid.coordinates, overlays.lit);
      }
      const s = pickedOf(selectedId) ?? top[0] ?? null;
      wave.show(pic, sweepFrom ?? (s ? [s.lon, s.lat] : null), reduced());
      sweepFrom = null;
      renderBar();
      updateFoot();
    } catch (err) {
      console.error(err);
    }
  }
  /** Outlines of the top sites and the selected one, from the real lit cells. */
  function updateFoot(): void {
    if (!litCur) return;
    const ids = new Set(mode === "ground" ? top.map((t) => t.id) : []);
    if (selectedId && mode === "ground") ids.add(selectedId);
    const features = [...ids].map((id) => {
      const f = footprint(id, litCur!, data.rasterMeta);
      f.properties = { id, sel: id === selectedId ? 1 : 0 };
      return f;
    });
    void map.setFootprints({ type: "FeatureCollection", features });
  }
  /** The wave again, from a spot the person clicked or chose. */
  function sweep(lon: number, lat: number): void {
    const pic = wave.picture;
    if (pic && overlays.lit) wave.show(pic, [lon, lat], reduced(), 950);
  }
  void map.setHexes(candidateIds);
  const schedule = () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(recompute);
  };
  function renderAll(): void {
    renderBar();
    renderSel();
    renderPlaces();
    renderResults();
    renderMonths();
  }

  const inScope = (id: string): boolean => k.muni === null || byId.get(id)!.muni === k.muni;

  function renderBar(): void {
    const inMuni = candidateIds.filter(inScope).length;
    const ha = ev.matching.reduce((s, m) => s + m.ha, 0);
    const n = ev.matching.length;
    const verb = n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? "ispunjavaju" : "ispunjava";
    $("mapbar").innerHTML = n
      ? `Uslove ${verb} <b class="mono" data-n="${n}">${thou(n)}</b> od ${thou(inMuni)} ${hexGen(inMuni)}, oko ${thou(ha)} ha${litHa ? `, od toga ${thou(litHa)} ha ćelija od 100 m` : ""}`
      : `Uslove ne ispunjava nijedan od ${thou(inMuni)} ${hexGen(inMuni)}`;
    countUp($("mapbar"));
  }

  const placeName = (s: PickedSite) => {
    const muni = names[s.muni];
    return s.settlementName && s.settlementM < 5000 ? `${muni}, kod mjesta ${s.settlementName}` : `${muni}, ${dec(s.lat, 3)} N, ${dec(s.lon, 3)} E`;
  };
  const shortName = (s: PickedSite) => (s.settlementName && s.settlementM < 5000 ? `${s.settlementName}` : `${dec(s.lat, 2)} N, ${dec(s.lon, 2)} E`);
  // in the narrow top-3 list a bilingual OSM name ("Donji Štoj - Shtoji i Poshtëm") shows its first form; the full name stays in the tooltip and the selected-place panel
  const listName = (s: PickedSite) => shortName(s).split(" - ")[0];

  const pickedOf = (id: string | null): PickedSite | null => {
    if (!id) return null;
    const t = top.find((x) => x.id === id);
    if (t) return t;
    const sc = scored.get(id);
    return sc ? toPicked(sc.cell, fs, cfg, data.protectedIds.has(id)) : null;
  };

  // ---- panel: selected place (bottom, left column of the results block) ----
  function renderSel(): void {
    const s = pickedOf(selectedId);
    const rank = s ? top.findIndex((t) => t.id === s.id) + 1 : 0;
    if (!s) {
      const failed = selectedId && ev.failed.has(selectedId);
      $("sel").innerHTML = `<h3 class="col-h">Odabrano mjesto</h3>` + (failed
        ? `<p class="nm"><b>${esc(names[byId.get(selectedId!)!.muni])}, isključeni šestougao</b></p><ul class="ln2 plain">${(ev.failed.get(selectedId!) ?? []).filter((r) => r !== "muni").slice(0, 3).map((r) => `<li>${REASON_TEXT[r]}</li>`).join("")}</ul>`
        : `<p class="nm"><b>Nijedno mjesto ne ispunjava uslove.</b></p><p class="meta">Popustite neki uslov ili kliknite na kartu da vidite šta je na tom mjestu.</p>`);
      return;
    }
    $("sel").innerHTML = `<h3 class="col-h"><span class="rk${rank ? "" : " x"}">${rank || "+"}</span>Odabrano mjesto</h3>
      <p class="nm"><b>${esc(placeName(s))}</b></p>
      <dl class="kp4">
        <div><dt>Snaga, kWp</dt><dd class="mono" data-n="${Math.round(s.kwp)}">${thou(s.kwp)}</dd></div>
        <div><dt>Godišnje, MWh</dt><dd class="mono" data-n="${Math.round(s.mwhYear)}">${thou(s.mwhYear)}</dd></div>
        <div><dt>Po kWp, kWh</dt><dd class="mono" data-n="${Math.round(s.kwhPerKwp)}">${thou(s.kwhPerKwp)}</dd></div>
        <div><dt>Zemljište, ha</dt><dd class="mono" data-n="${Math.round(s.eligibleHa)}">${Math.round(s.eligibleHa)}</dd></div>
      </dl>
      <p class="meta">Preliminarna ocjena ${s.score} od 100, ${s.confidence === "niska" ? "niska" : "srednja"} pouzdanost. Model ne vidi sjenu zgrada i drveća, ni slobodnu snagu mreže.</p>
      <p class="acts"><button type="button" class="tg" data-fly="${s.id}">Približi na karti</button><a class="tg" href="#detalji">Faktori ocjene</a></p>`;
    countUp($("sel"));
  }

  // ---- panel: Montenegro icon with the opština count (25), and the three places of the selected or hovered opština ----
  function renderPlaces(): void {
    const scopeIdx = hoverMuni ?? k.muni;
    let list = top;
    if (hoverMuni !== null && hoverMuni !== k.muni) {
      const sub: Evaluation = { matching: ev.matching.filter((m) => m.cell.muni === hoverMuni), failed: ev.failed };
      list = pickTop(sub, fs, cfg, data.protectedIds, 3, false);
    }
    const slug = scopeIdx === null ? null : data.slugs[scopeIdx];
    const scope = scopeIdx === null ? "cijela Crna Gora" : names[scopeIdx];
    const preview = hoverMuni !== null && hoverMuni !== k.muni;
    const rows = list.length
      ? list
          .map(
            (s, i) => `<li><button type="button" data-place="${s.id}" class="pl-row${s.id === selectedId ? " on" : ""}"><span class="rk">${i + 1}</span><span class="pl-n"><b title="${esc(shortName(s))}">${esc(listName(s))}</b><i title="${esc(names[s.muni])}">${esc(names[s.muni])}</i></span><span class="pl-v mono"><span data-n="${Math.round(s.kwhPerKwp)}">${thou(s.kwhPerKwp)}</span><span class="sr-only"> kWh po kWp</span></span></button></li>`,
          )
          .join("")
      : `<li class="pl-none">${scopeIdx === null ? "U cijeloj Crnoj Gori" : `U opštini ${esc(names[scopeIdx])}`} nijedno mjesto ne ispunjava uslove.</li>`;
    const html = `<div class="mi"><div class="mi-g">${iconSvg(icon, slug)}<b class="mi-n mono">${names.length}</b></div>
      <div class="mi-t"><b>${names.length % 10 >= 2 && names.length % 10 <= 4 && (names.length % 100 < 12 || names.length % 100 > 14) ? "opštine" : "opština"}</b><span>${preview ? "pregled, " : ""}${esc(scope)}</span></div></div>
      ${list.length ? `<p class="pl-unit" aria-hidden="true">kWh po kWp godišnje</p>` : ""}<ol class="pl-list" aria-label="Tri predložena mjesta">${rows}</ol>
      ${list.length ? `<p class="meta">${k.muni === null && scopeIdx === null ? `Tri mjesta u cijeloj zemlji su najmanje ${COUNTRY_MIN_GAP_M / 1000} km jedno od drugog (vazdušna udaljenost, ne po putu).` : "Zadržite pokazivač na opštini da vidite njena tri mjesta."}</p>` : ""}`;
    const el = $("places");
    if (el.dataset.h !== html) {
      el.dataset.h = html;
      el.innerHTML = html;
      countUp(el);
    }
  }

  // ---- panel: PVGIS evidence (static after load) ----
  function renderPv(): void {
    const v = data.validation.validation_summary;
    $("pvgis").innerHTML = `<div class="pv-top">${ringSvg(v.mae_kwh_pct, `${dec(v.mae_kwh_pct)} %`, `Prosječno odstupanje od PVGIS-a je ${dec(v.mae_kwh_pct)} posto`)}
      <div><h3 class="col-h">Prema PVGIS-u</h3><p class="meta"><b>Na ${v.n} imenovanih mjesta ${dec(v.mae_kwh_pct)} %</b>, najveća razlika ${dec(v.max_abs_err_kwh_pct)} %. ${INDEPENDENT_CHECK}</p></div></div>
      <div class="pv-mini"><span class="pv-ax mono" aria-hidden="true">+10 %</span>${validationMiniSvg(data.validation)}<span class="pv-ax mono" aria-hidden="true">-10 %</span></div>
      <p class="meta">Svaka crta je jedno od ${v.n} mjesta, iznad nule je naš model viši od PVGIS-a. PVGIS je i sam model, a ne mjerenje.</p>`;
  }

  // ---- detail cards (below the composition) ----
  function factorBars(s: PickedSite): string {
    return (Object.keys(FACTOR_LABEL) as Array<keyof SolarSite["factors"]>)
      .map((f) => {
        const w = cfg.site_score.weights[f];
        const v = s.factors[f];
        return `<li><span>${FACTOR_LABEL[f]}</span><i class="mono">težina ${Math.round(w * 100)} %</i><div class="bar" role="img" aria-label="${FACTOR_LABEL[f]}: ${Math.round(v * 100)} od 100"><u style="width:${Math.round(v * 100)}%"></u></div><b class="mono">${Math.round(v * 100)}</b></li>`;
      })
      .join("");
  }

  function siteCard(s: PickedSite, rank: number | null, open: boolean): string {
    const ex = explainSite(s, names[s.muni], rank ?? 0);
    const lines = ex.lines.map((l) => `<li><span>${esc(l.text)}</span></li>`).join("");
    const head = rank ? `<span class="rk">${rank}</span>` : `<span class="rk x">+</span>`;
    return `<article class="site${open ? " open" : ""}" data-id="${s.id}">
      <button type="button" class="site-h" aria-expanded="${open}" data-site="${s.id}">
        ${head}<span class="site-n"><b>${esc(placeName(s))}</b><i class="mono">preliminarna ocjena ${s.score} od 100, ${s.confidence === "niska" ? "niska" : "srednja"} pouzdanost</i></span>
      </button>
      <dl class="kpis">
        <div><dt>Snaga</dt><dd class="mono">${thou(s.kwp)} kWp</dd></div>
        <div><dt>Godišnje</dt><dd class="mono">${thou(s.mwhYear)} MWh</dd></div>
        <div><dt>Po kWp</dt><dd class="mono">${thou(s.kwhPerKwp)} kWh</dd></div>
        <div><dt>Zemljište</dt><dd class="mono">${Math.round(s.eligibleHa)} ha</dd></div>
      </dl>
      <p class="kp-n">Snaga je ${Math.round(s.eligibleHa)} ha puta 600 kWp po hektaru, godišnja energija je ta snaga puta proizvodnja po kWp.</p>
      <div class="site-b"${open ? "" : " hidden"}>
        <h4>Faktori ocjene</h4>
        <ul class="fx">${factorBars(s)}</ul>
        <h4>Činjenice o mjestu</h4>
        <ul class="ln2">${lines}</ul>
        ${s.inProtected ? `<p class="warn">Centar šestougla leži u zaštićenom području iz OSM-a. Provjerite status prije bilo kakvog planiranja.</p>` : ""}
        <p class="conf">${esc(ex.confidence)}</p>
        <button type="button" class="btn ghost" data-fly="${s.id}">Približi na karti</button>
      </div></article>`;
  }

  function reasonsCard(id: string): string {
    const c = byId.get(id)!;
    const rs = ev.failed.get(id) ?? [];
    const why = rs.filter((r) => r !== "muni").map((r) => `<li>${REASON_TEXT[r]}</li>`).join("");
    return `<article class="site open" data-id="${id}"><div class="site-h static"><span class="rk x">?</span><span class="site-n"><b>${esc(names[c.muni])}, isključeni šestougao</b><i class="mono">ne ispunjava vaše uslove</i></span></div>
      <p class="kp-n">Razlozi:</p><ul class="ln2 plain">${why || "<li>nije u odabranoj opštini</li>"}</ul></article>`;
  }

  function emptyHtml(): string {
    const counts = new Map<Reason, number>();
    for (const [id, rs] of ev.failed) {
      if (!inScope(id)) continue;
      for (const r of rs) if (r !== "muni") counts.set(r, (counts.get(r) ?? 0) + 1);
    }
    const list = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 3);
    const inMuni = candidateIds.filter(inScope).length;
    const why = inMuni === 0
      ? `<p>${k.muni === null ? "U podacima nema šestouglova s dovoljno pogodnog zemljišta." : `U opštini ${esc(names[k.muni])} nema šestouglova s dovoljno pogodnog zemljišta (najmanje ${cfg.eligible.min_site_ha} ha), pa ovdje model ne nudi mjesto. Pokušajte susjednu opštinu.`}</p>`
      : `<p>Najviše šestouglova ispada zbog ovih uslova, a jedan šestougao može ispasti zbog više njih:</p><ul class="ln2 plain">${list.map(([r, n]) => `<li>${REASON_TEXT[r]}, ${thou(n)} ${hexNom(n)}</li>`).join("")}</ul><p>Popustite te uslove ili se vratite na početne vrijednosti.</p>`;
    return `<div class="empty"><h3>Nijedno mjesto ne ispunjava uslove</h3>${why}</div>`;
  }

  function renderResults(): void {
    const el = $("results");
    const scope = k.muni === null ? "Crna Gora" : names[k.muni];
    const inTop = selectedId !== null && top.some((t) => t.id === selectedId);
    let extra = "";
    if (selectedId && !inTop) {
      const sc = scored.get(selectedId);
      extra = sc
        ? `<h3 class="sub">Odabrano na karti</h3>${siteCard(toPicked(sc.cell, fs, cfg, data.protectedIds.has(selectedId)), null, true)}`
        : ev.failed.has(selectedId) ? `<h3 class="sub">Odabrano na karti</h3>${reasonsCard(selectedId)}` : "";
    }
    el.innerHTML = `<div class="pn-h"><h3>${top.length === 3 ? "Najbolja tri mjesta" : "Najbolja mjesta"}, ${esc(scope)}</h3></div>
      <p class="note mono tmp">preliminarna ocjena: težine još nisu potvrdili stručnjaci</p>
      ${top.length ? top.map((s, i) => siteCard(s, i + 1, s.id === selectedId)).join("") : emptyHtml()}
      ${top.length && top.length < 3 ? `<p class="note">${ev.matching.length <= top.length ? "Samo toliko šestouglova ispunjava uslove." : `Ostali šestouglovi koji ispunjavaju uslove (${thou(ev.matching.length - top.length)}) leže odmah uz ova mjesta ili preblizu, pa ih ne računamo kao posebna.`}</p>` : ""}
      ${extra}`;
  }

  function nearestPlace(lat: number, lon: number) {
    let best = data.monthly[0];
    let bd = Infinity;
    for (const p of data.monthly) {
      const d = haversineM([lat, lon], [p.lat, p.lon]);
      if (d < bd) { bd = d; best = p; }
    }
    return { place: best, km: bd / 1000 };
  }

  function renderMonths(): void {
    const sel = $<HTMLSelectElement>("monthsel");
    const s = pickedOf(selectedId);
    let place = data.monthly.find((p) => p.name === sel.value) ?? data.monthly[0];
    let nt = "";
    if (s && !monthManual) {
      const n = nearestPlace(s.lat, s.lon);
      place = n.place;
      sel.value = place.name;
      nt = `Najbliže mjesto s PVGIS serijom je ${esc(place.name)}, oko ${dec(n.km, 0)} km od odabranog mjesta (vazdušna udaljenost, ne po putu). `;
    }
    $("monthchart").innerHTML = monthlySvg(place);
    $("monthtext").innerHTML = `${nt}Ukupno ${thou(place.E_y)} kWh po kWp godišnje. Ovo je PVGIS, evropski model zasnovan na satelitskim snimcima, a ne mjerenje, i ne vrijedi tačno za vašu parcelu.${s ? ` Naš model za odabrano mjesto: ${thou(s.kwhPerKwp)} kWh po kWp godišnje.` : ""}`;
  }

  // ---- click read-out: what our layers say at one spot, plus live PVGIS and weather for the same point ----
  const ASPECTS: Array<[string, number]> = [["Jug", 0], ["Jugoistok", -45], ["Jugozapad", 45], ["Istok", -90], ["Zapad", 90]];
  const live = { angle: 30, aspect: 0, loss: Math.round(cfg.model.system_loss * 100) };
  interface Probe {
    lon: number;
    lat: number;
    cellId: string;
    gi: number;
    yv: number | null;
    tr: TerrainPlanes | "wait" | null;
    state: "load" | "ok" | "fail";
    res?: PvgisResult;
    opt?: PvgisOptimal | null;
    wx: Weather | "wait" | "fail";
  }
  let ps: Probe | null = null;
  let liveTimer = 0;

  const selHtml = (id: string, label: string, opts: Array<[string, number]>, cur: number) =>
    `<label>${label}<select data-pp-p="${id}">${opts.map(([t, v]) => `<option value="${v}"${v === cur ? " selected" : ""}>${t}</option>`).join("")}</select></label>`;

  function liveHtml(p: Probe): string {
    const defLoss = Math.round(cfg.model.system_loss * 100);
    const isDefault = live.angle === 30 && live.aspect === 0 && live.loss === defLoss;
    const params = `<div class="pp-sel">${selHtml("angle", "Nagib", [0, 15, 30, 45, 60, 90].map((a) => [`${a}°`, a] as [string, number]), live.angle)}
      ${selHtml("aspect", "Okrenut prema", ASPECTS, live.aspect)}${selHtml("loss", "Gubici", [10, 14, 18, 22].map((a) => [`${a} %`, a] as [string, number]), live.loss)}</div>`;
    let body = "";
    if (p.state === "load") body = `<p class="pp-m">Pitam PVGIS za ovu tačku.</p>`;
    else if (p.state === "ok" && p.res) {
      const r = p.res;
      const cmp = p.yv !== null && isDefault
        ? `<p class="pp-m">Naš model za istu tačku: <b class="mono">${thou(p.yv)}</b>, razlika ${p.yv - r.yearKwh > 0 ? "+" : ""}${dec(((p.yv - r.yearKwh) / r.yearKwh) * 100)} %</p>`
        : `<p class="pp-m">Naš model računa samo panel nagnut 30° prema jugu uz gubitke ${defLoss} %, pa poređenje vrijedi samo za te postavke.</p>`;
      const opt = p.opt
        ? `<p class="pp-m">Najbolji položaj panela ovdje: nagib <b class="mono">${p.opt.angle}°</b>, ${Math.abs(p.opt.aspect) < 5 ? "prema jugu" : `${Math.abs(p.opt.aspect)}° od juga`}, <b class="mono">${thou(p.opt.yearKwh)}</b> kWh po kWp godišnje.</p>`
        : "";
      body = `<p class="pp-big"><b class="mono">${thou(r.yearKwh)}</b> kWh po kWp godišnje</p>
        <p class="pp-m">PVGIS ${esc(r.db)}, godine ${r.years}. Zračenje na ravan panela ${thou(r.irradiation)} kWh po m².</p>${cmp}${opt}<div class="pp-chart">${monthsMiniSvg(r.monthly)}</div>`;
    } else {
      // real data only: no value from another place when PVGIS does not answer
      body = `<p class="pp-m">${PV_DOWN}</p><button type="button" class="tg" data-pv-retry>Pokušaj ponovo</button>`;
    }
    return `<div class="pp-live"><h5>PVGIS uživo <i>EU JRC</i></h5>${params}${body}</div>`;
  }

  function probeHtml(p: Probe): string {
    const rows: string[] = [];
    const row = (label: string, value: string) => rows.push(`<div><dt>${label}</dt><dd>${value}</dd></div>`);
    if (yieldBytes === null) rows.push(`<div><dt>Naš prinos</dt><dd>još se učitava</dd></div>`);
    else if (p.yv === null) rows.push(`<div><dt>Naš prinos</dt><dd>van Crne Gore</dd></div>`);
    else row("Naš prinos, kWh/kWp", `<b class="mono">${thou(p.yv)}</b>`);
    const tr = p.tr;
    if (tr === "wait") rows.push(`<div><dt>Teren</dt><dd>učitavam, 3 MB</dd></div>`);
    else if (tr && p.gi >= 0 && tr.slope[p.gi] !== 255) {
      row("Nagib", `<b class="mono">${dec(tr.slope[p.gi] / 2)}°</b>`);
      row("Visina", `<b class="mono">${thou(tr.elevation[p.gi] * 10)}</b> m`);
      row("Zemljište", WORLDCOVER[tr.cover[p.gi] * 10] ?? "nepoznato");
    }
    row("Zaštićeno", pointInPolys(p.lon, p.lat, protPolys) ? "da, prema OSM-u" : "nije u sloju");
    let hexLine = "";
    const c = byId.get(p.cellId);
    if (c) {
      if (!isCandidate(c, cfg)) hexLine = "Šestougao: premalo pogodnog zemljišta ili nedostaju podaci.";
      else {
        const rs = ev.failed.get(p.cellId);
        hexLine = rs
          ? `Šestougao ne ispunjava uslove: ${rs.filter((r) => r !== "muni").map((r) => REASON_TEXT[r]).slice(0, 3).join("; ") || "druga opština"}.`
          : scored.has(p.cellId) ? `Šestougao ispunjava vaše uslove, ocjena ${scored.get(p.cellId)!.score} od 100.` : "";
        if (c.roadM !== null && c.gridM !== null) hexLine += ` Put oko ${c.roadM < 100 ? "manje od 100 m" : km(Math.round(c.roadM / 10) * 10)}, dalekovod oko ${c.gridM < 100 ? "manje od 100 m" : km(Math.round(c.gridM / 10) * 10)} (vazdušna udaljenost, ne po putu).`;
      }
    }
    const wx = p.wx;
    const wxLine = wx === "wait" ? "Vrijeme: učitavam." : wx === "fail" ? "Vrijeme trenutno nije dostupno." : `Sada: <b class="mono">${dec(wx.tempC, 0)} °C</b>, oblačnost ${Math.round(wx.cloudPct)} %, zračenje ${Math.round(wx.radiation)} W po m² <i>Open-Meteo</i>`;
    return `<div class="pp"><h4>Odabrana tačka <span class="mono">${dec(p.lat, 4)} N, ${dec(p.lon, 4)} E</span></h4><dl>${rows.join("")}</dl>
      ${liveHtml(p)}
      ${hexLine ? `<p class="pp-m">${hexLine}</p>` : ""}
      ${c && scored.has(p.cellId) ? `<button type="button" class="tg" data-pp="${p.cellId}">Odaberi ovaj šestougao</button>` : ""}
      <p class="pp-m pp-w">${wxLine}</p></div>`;
  }

  const redraw = (p: Probe) => {
    if (ps === p) $("probe-body").innerHTML = probeHtml(p);
  };

  let liveRun = 0; // only the newest PVGIS call may write its result
  async function runLive(p: Probe): Promise<void> {
    const run = ++liveRun;
    p.state = "load";
    p.res = undefined;
    redraw(p);
    // one automatic retry, then the plain message and the "Pokušaj ponovo" button
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        if (attempt) pvgisRetry();
        const [res, opt] = await Promise.all([pvgisCalc(p.lat, p.lon, { ...live }), pvgisOptimal(p.lat, p.lon, live.loss).catch(() => null)]);
        if (run !== liveRun) return;
        p.res = res;
        p.opt = opt;
        p.state = "ok";
        return redraw(p);
      } catch (err) {
        if (run !== liveRun) return;
        console.warn(`PVGIS live call failed (attempt ${attempt + 1}):`, err);
      }
    }
    p.state = "fail";
    redraw(p);
  }

  async function probe(lon: number, lat: number): Promise<void> {
    const gi = gridIndex(lon, lat, data.rasterMeta);
    const p: Probe = {
      lon, lat, cellId: latLngToCell(lat, lon, 8), gi,
      yv: yieldBytes && gi >= 0 ? decodeYield(yieldBytes[gi], data.rasterMeta) : null,
      tr: "wait", state: "load", wx: "wait",
    };
    ps = p;
    sweep(lon, lat);
    toggleDrawer(false);
    toggleLayers(false);
    $("probe").hidden = false;
    void map.showProbe(lon, lat);
    redraw(p);
    void ensureTerrain().then((tr) => { p.tr = tr; }, () => { p.tr = null; }).then(() => redraw(p));
    void weatherNow(lat, lon).then((w) => { p.wx = w; }, () => { p.wx = "fail"; }).then(() => redraw(p));
    void runLive(p);
  }

  const probeEl = $("probe-body");
  probeEl.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-pp]");
    if (b) pick(b.dataset.pp!, "map");
    if ((e.target as HTMLElement).closest("[data-pv-retry]") && ps) { pvgisRetry(); void runLive(ps); }
  });
  probeEl.addEventListener("change", (e) => {
    const t = e.target as HTMLSelectElement;
    const which = t.dataset.ppP as "angle" | "aspect" | "loss" | undefined;
    if (!which || !ps) return;
    live[which] = Number(t.value);
    const p = ps;
    clearTimeout(liveTimer);
    liveTimer = window.setTimeout(() => void runLive(p), 150);
  });
  const closeProbe = () => {
    $("probe").hidden = true;
    ps = null;
    map.clearProbe();
  };
  $("probe-x").addEventListener("click", closeProbe);

  // ---- place search (Photon, OpenStreetMap data) ----
  const qEl = $<HTMLInputElement>("q");
  const qRes = $("q-res");
  let qTimer = 0;
  let qCtl: AbortController | null = null;
  qEl.addEventListener("input", () => {
    clearTimeout(qTimer);
    qCtl?.abort();
    if (qEl.value.trim().length < 3) { qRes.hidden = true; return; }
    qTimer = window.setTimeout(async () => {
      const ctl = new AbortController();
      qCtl = ctl;
      try {
        const found = await searchPlace(qEl.value, ctl.signal);
        qRes.innerHTML = found.length
          ? found.map((f, i) => `<li><button type="button" data-q="${i}"><b>${esc(f.name)}</b><i>${esc(f.detail)}</i></button></li>`).join("") + `<li class="q-src">Photon, OpenStreetMap</li>`
          : `<li class="q-src">Nema rezultata u Crnoj Gori.</li>`;
        qRes.hidden = false;
        qRes.onclick = (e) => {
          const b = (e.target as HTMLElement).closest<HTMLElement>("[data-q]");
          if (!b) return;
          const f = found[Number(b.dataset.q)];
          qRes.hidden = true;
          qEl.value = f.name;
          map.flyTo(f.lat, f.lon, 11);
          pointAt(f.lon, f.lat);
        };
      } catch (err) {
        if (ctl.signal.aborted) return;
        console.warn("Photon search failed:", err);
        qRes.innerHTML = `<li class="q-src">Pretraga mjesta trenutno nije dostupna. Karta i slojevi rade dalje.</li>`;
        qRes.hidden = false;
      }
    }, 350);
  });
  $("search").addEventListener("submit", (e) => e.preventDefault());

  // ---- selection ----
  function pick(id: string | null, from: "map" | "marker" | "card"): void {
    if (id === selectedId && from === "card") return;
    selectedId = id;
    userPicked = id !== null;
    updateFoot();
    const ps2 = pickedOf(id);
    if (ps2 && from !== "map") sweep(ps2.lon, ps2.lat);
    renderSel();
    renderPlaces();
    renderResults();
    renderMonths();
  }

  // ---- roof view: one PVGIS call per point, tilt and direction, scaled to the user's kWp (maths in analysis/roof.ts) ----
  const LEAD = { roof: "Kliknite na kartu ili potražite mjesto.", ground: "Odaberite opštinu i uslove." };
  const LEAD_LONG = {
    roof: "Kliknite na kartu ili potražite mjesto, upišite snagu i nagib krova, pa evropski model PVGIS izračuna koliko struje možete očekivati godišnje. To je procjena, a ne mjerenje. Iznos u eurima je samo vaša cijena struje puta energija i označen je kao demo, jer nemamo provjerenu cijenu ni pravila obračuna viška.",
    ground: "Odaberite opštinu i uslove, pa karta pokaže gdje bi solarna elektrana na zemlji imala najviše smisla. Ocjena je preliminarna, jer težine još nisu potvrdili stručnjaci.",
  };
  const ROOF_ASPECTS: Array<[string, number]> = [["Jug", 0], ["Jugoistok", -45], ["Jugozapad", 45], ["Istok", -90], ["Zapad", 90], ["Sjever", 180]];
  interface RoofPer { yearKwh: number; monthly: number[]; db?: string; years?: string }
  const roof = { pt: null as { lat: number; lon: number } | null, kwp: 5, angle: 30, aspect: 0, tariff: "", per: null as RoofPer | null, state: "idle" as "idle" | "load" | "ok" | "fail" };
  $("modesw").innerHTML = `<button type="button" class="tg" data-mode="roof" aria-pressed="true">Moj krov</button><button type="button" class="tg" data-mode="ground" aria-pressed="false">Elektrana na zemlji</button>`;
  $("roofform").innerHTML = `<label class="field fcol"><span>Snaga, kWp</span><input id="r-kwp" type="number" min="0.5" max="100" step="0.5" value="${roof.kwp}" inputmode="decimal"></label>
    <label class="field"><span>Nagib krova</span><select id="r-angle">${[0, 15, 30, 45, 60].map((a) => `<option value="${a}"${a === roof.angle ? " selected" : ""}>${a}°</option>`).join("")}</select></label>
    <label class="field"><span>Okrenut prema</span><select id="r-aspect">${ROOF_ASPECTS.map(([t, v]) => `<option value="${v}">${t}</option>`).join("")}</select></label>
    <p class="note" id="r-hint">Nagib 30° prema jugu je dobar početak, a ravan krov je 0°.</p>`;
  $("roofnote").innerHTML = `<h3 class="col-h">Račun u eurima <span class="chip demo">demo</span></h3>
    <label class="field"><span>Cijena struje, EUR po kWh</span><input id="r-tariff" type="text" inputmode="decimal" placeholder="na primjer 0,12" autocomplete="off"></label>
    <p class="meta" id="saving" aria-live="polite"></p>`;
  $("roof-cant").innerHTML = ["Sjenu susjednih zgrada i drveća, računa se samo sjena brda.", "Stanje i nosivost krova.", "Dozvolu i priključak, o tome odlučuje distributer.", "Inverter i bateriju.", "Koliko struje potrošite sami i kako se višak obračunava, pa je iznos u eurima gruba gornja granica."].map((t) => `<li>${t}</li>`).join("");

  const roofInput = () => clampRoof({ kwp: roof.kwp, angle: roof.angle, aspect: roof.aspect });
  function renderSaving(): void {
    const el = $("saving");
    if (!roof.per) { el.textContent = "Prvo odaberite mjesto na karti."; return; }
    if (roof.tariff.trim() === "") { el.textContent = "Bez cijene ne prikazujemo iznos u eurima."; return; }
    const yearKwh = roofEnergy(roof.per, roofInput().kwp).yearKwh;
    const eur = roofSavingsEur(yearKwh, parseTariff(roof.tariff));
    el.innerHTML = eur === null
      ? "Upišite broj veći od nule, na primjer 0,12."
      : `Uz cijenu od ${esc(roof.tariff.trim())} EUR po kWh, panel vam godišnje uštedi oko <b class="mono">${thou(eur)} €</b> <span class="chip demo">demo</span><br>Računamo ovako: krov godišnje daje oko ${thou(yearKwh)} kWh, a svaki kWh množimo vašom cijenom.`;
  }
  const MONTH_FULL = ["januar", "februar", "mart", "april", "maj", "jun", "jul", "avgust", "septembar", "oktobar", "novembar", "decembar"];
  const MONTH_IN = ["januaru", "februaru", "martu", "aprilu", "maju", "junu", "julu", "avgustu", "septembru", "oktobru", "novembru", "decembru"];
  function monthsNote(monthly: number[]): string {
    const hi = monthly.indexOf(Math.max(...monthly)), lo = monthly.indexOf(Math.min(...monthly));
    return `Najviše u ${MONTH_IN[hi]}, oko ${thou(monthly[hi])} kWh; najmanje u ${MONTH_IN[lo]}, oko ${thou(monthly[lo])} kWh.`;
  }
  function monthTip(i: number): string {
    const kwh = roof.per ? roofEnergy(roof.per, roofInput().kwp).monthly[i] : 0;
    const eur = roofSavingsEur(kwh, parseTariff(roof.tariff));
    return `<b>${MONTH_FULL[i][0].toUpperCase()}${MONTH_FULL[i].slice(1)}</b>: oko ${thou(kwh)} kWh${eur === null ? "" : `, oko ${thou(eur)} € (demo)`}`;
  }
  function wireMonthTip(root: HTMLElement): void {
    const tip = root.querySelector<HTMLElement>(".mtip");
    if (!tip) return;
    const show = (e: Event) => {
      const r = (e.target as Element).closest<SVGRectElement>("rect[data-i]");
      if (!r) { tip.hidden = true; return; }
      tip.innerHTML = monthTip(Number(r.dataset.i));
      tip.hidden = false;
      const b = r.getBoundingClientRect(), c = root.getBoundingClientRect();
      const x = Math.min(Math.max(b.left + b.width / 2 - c.left, tip.offsetWidth / 2), c.width - tip.offsetWidth / 2);
      tip.style.left = `${x}px`;
      tip.style.top = `${Math.max(b.top - c.top - 22, tip.offsetHeight)}px`;
    };
    root.addEventListener("pointerover", show);
    root.addEventListener("pointerdown", show);
    root.addEventListener("pointerleave", () => { tip.hidden = true; });
  }
  function renderRoof(): void {
    const el = $("roofres");
    const head = `<h3 class="col-h">Vaš krov</h3>`;
    if (!roof.pt) el.innerHTML = head + `<p class="meta">Kliknite na kartu ili potražite mjesto, pa se ovdje pojavi procjena.</p>`;
    else if (!(roof.kwp >= 0.5)) el.innerHTML = head + `<p class="meta">Upišite snagu sistema, najmanje 0,5 kWp.</p>`;
    else if (roof.state === "fail") el.innerHTML = head + `<p class="meta">${PV_DOWN}</p><button type="button" class="tg" id="roof-retry">Pokušaj ponovo</button>`;
    else if (roof.state === "load" || !roof.per) el.innerHTML = head + `<p class="meta">Pitam PVGIS za ovu tačku.</p>`;
    else {
      const e = roofEnergy(roof.per, roofInput().kwp);
      const capped = roof.kwp > roofInput().kwp ? `<p class="meta">Računamo za najviše ${thou(roofInput().kwp)} kWp, veći sistemi nisu krov nego elektrana.</p>` : "";
      const src = `<p class="meta">PVGIS ${esc(roof.per.db ?? "")}, godine ${roof.per.years ?? ""}, gubici ${Math.round(cfg.model.system_loss * 100)} %.</p>`;
      el.innerHTML = `${head}<p class="nm"><b class="mono">${dec(roof.pt.lat, 3)} N, ${dec(roof.pt.lon, 3)} E</b></p>
        <p class="pp-big"><b class="mono">${thou(e.yearKwh)}</b> kWh godišnje</p>
        <p class="meta">Svaki stubac je jedan mjesec: što je viši, panel tog mjeseca proizvede više struje. Dodirnite ili pređite mišem preko stubca za iznos.</p>
        <div class="pp-chart mchart">${monthsMiniSvg(e.monthly, "kWh")}<div class="mtip" role="status" hidden></div></div>
        <p class="meta">${monthsNote(e.monthly)}</p>${capped}${src}
        <p class="meta">Ovo je satelitski model EU JRC-a, a ne brojilo.</p>`;
    }
    renderSaving();
    el.querySelector("#roof-retry")?.addEventListener("click", () => { pvgisRetry(); void runRoof(); });
    const mc = el.querySelector<HTMLElement>(".mchart");
    if (mc) wireMonthTip(mc);
  }
  let roofRun = 0; // only the newest PVGIS call may write its result
  async function runRoof(): Promise<void> {
    if (!roof.pt) return renderRoof();
    const run = ++roofRun;
    const { lat, lon } = roof.pt;
    const r = roofInput();
    roof.state = "load";
    roof.per = null; // the old answer was for other settings
    renderRoof();
    // one automatic retry, then the plain message; never a value from another place
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        if (attempt) pvgisRetry();
        const res = await pvgisCalc(lat, lon, { angle: r.angle, aspect: r.aspect, loss: Math.round(cfg.model.system_loss * 100) });
        if (run !== roofRun) return;
        roof.per = { yearKwh: res.yearKwh, monthly: res.monthly, db: res.db, years: res.years };
        roof.state = "ok";
        return renderRoof();
      } catch (err) {
        if (run !== roofRun) return;
        console.warn(`PVGIS roof call failed (attempt ${attempt + 1}):`, err);
      }
    }
    roof.state = "fail";
    renderRoof();
  }
  let roofTimer = 0;
  const roofLater = () => {
    clearTimeout(roofTimer);
    roofTimer = window.setTimeout(() => void runRoof(), 300);
  };
  function setRoofPoint(lon: number, lat: number): void {
    roof.pt = { lat, lon };
    void map.showProbe(lon, lat);
    void runRoof();
  }
  function pointAt(lon: number, lat: number): void {
    if (mode === "roof") setRoofPoint(lon, lat);
    else void probe(lon, lat);
  }
  $("roofform").addEventListener("input", (e) => {
    const t = e.target as HTMLInputElement;
    if (t.id === "r-kwp") {
      roof.kwp = Number(t.value);
      if (roof.per) renderRoof();
    } else if (t.id === "r-angle") {
      roof.angle = Number(t.value);
      roofLater();
    } else if (t.id === "r-aspect") {
      roof.aspect = Number(t.value);
      roofLater();
    }
  });
  $("roofnote").addEventListener("input", (e) => {
    const t = e.target as HTMLInputElement;
    if (t.id !== "r-tariff") return;
    roof.tariff = t.value;
    renderSaving();
  });
  function setMode(m: "roof" | "ground"): void {
    mode = m;
    const on = m === "roof";
    $("roofform").hidden = !on;
    $("controls").hidden = on;
    for (const id of ["roofres", "roofnote"]) $(id).hidden = !on;
    for (const id of ["sel", "places", "detalji"]) $(id).hidden = on;
    $("krov-info").hidden = !on;
    $("lead").textContent = LEAD[m];
    $("lead-long").textContent = LEAD_LONG[m];
    $("modesw").querySelectorAll<HTMLElement>("[data-mode]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === m)));
    const lit = $("viewsw").querySelector<HTMLElement>('[data-ov="lit"]')!;
    lit.hidden = on;
    closeProbe();
    if (overlays.lit === on) toggleOverlay(lit);
    if (on) {
      void map.setTop([], () => {});
      updateFoot();
      if (roof.pt) void map.showProbe(roof.pt.lon, roof.pt.lat);
      renderRoof();
    } else recompute();
  }
  $("modesw").addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-mode]");
    if (b && b.dataset.mode === "roof" && opts) opts.onRoof();
    else if (b && b.dataset.mode !== mode) setMode(b.dataset.mode as "roof" | "ground");
  });

  // ---- events ----
  const root = document.querySelector<HTMLElement>(".sol")!;
  root.addEventListener("input", (e) => {
    const t = e.target as HTMLInputElement;
    if (t.type !== "range") return;
    const def = SLIDERS.find((d) => `sl-${d.id}` === t.id);
    if (!def) return;
    const v = Number(t.value);
    def.write(k, v);
    $(`out-${def.id}`).textContent = def.show(v);
    t.style.setProperty("--p", `${((v - def.min) / (def.max - def.min)) * 100}%`);
    schedule();
  });
  const toggleDrawer = (on: boolean) => {
    $("drawer").hidden = !on;
    $("more").setAttribute("aria-expanded", String(on));
    if (on) { toggleLayers(false); $("probe").hidden = true; }
  };
  const toggleLayers = (on: boolean) => {
    $("layers").hidden = !on;
    $("layers-btn").setAttribute("aria-expanded", String(on));
    if (on) toggleDrawer(false);
  };
  $("more").addEventListener("click", () => toggleDrawer($("drawer").hidden === true));
  $("drawer-x").addEventListener("click", () => toggleDrawer(false));
  $("layers-btn").addEventListener("click", () => toggleLayers($("layers").hidden === true));
  addEventListener("keydown", (e) => {
    if (e.key === "Escape") { toggleDrawer(false); toggleLayers(false); closeProbe(); }
  });

  root.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
    if (!b) return;
    if (b.dataset.aspect) {
      const i = Number(b.dataset.aspect);
      k.aspects[i] = !k.aspects[i];
      b.setAttribute("aria-pressed", String(k.aspects[i]));
    } else if (b.dataset.cover) {
      const c = b.dataset.cover as CoverKey;
      k.covers[c] = !k.covers[c];
      b.setAttribute("aria-pressed", String(k.covers[c]));
    } else if (b.id === "prot") {
      k.excludeProtected = !k.excludeProtected;
      b.setAttribute("aria-pressed", String(k.excludeProtected));
    } else if (b.id === "reset") {
      const d = defaultConstraints();
      Object.assign(k, { ...d, muni: k.muni });
      root.querySelectorAll<HTMLInputElement>("input[type=range]").forEach((inp) => {
        const def = SLIDERS.find((x) => `sl-${x.id}` === inp.id)!;
        inp.value = String(def.read(k));
        inp.dispatchEvent(new Event("input", { bubbles: true }));
      });
      root.querySelectorAll<HTMLButtonElement>("[data-aspect],[data-cover]").forEach((x) => x.setAttribute("aria-pressed", "true"));
      $("prot").setAttribute("aria-pressed", "true");
      return;
    } else return;
    schedule();
  });
  muniEl.addEventListener("change", () => {
    k.muni = muniEl.value === "" ? null : Number(muniEl.value);
    userPicked = false;
    selectedId = null;
    monthManual = false;
    void map.setMuni(k.muni);
    schedule();
  });

  // fly to a place from any panel
  root.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    const fly = t.closest<HTMLElement>("[data-fly]");
    if (fly) {
      const s = pickedOf(fly.dataset.fly!);
      if (s) map.flyTo(s.lat, s.lon);
      return;
    }
    const place = t.closest<HTMLElement>("[data-place]");
    if (place) {
      const id = place.dataset.place!;
      const c = byId.get(id)!;
      const sc = scored.get(id);
      pick(id, "card");
      const s = top.find((x) => x.id === id) ?? (sc ? toPicked(sc.cell, fs, cfg, data.protectedIds.has(id)) : null);
      if (s) map.flyTo(s.lat, s.lon, 11);
      void c;
      return;
    }
    const h = t.closest<HTMLElement>("[data-site]");
    if (h) {
      const id = h.dataset.site!;
      if (id === selectedId) {
        const body = h.closest(".site")!.querySelector<HTMLElement>(".site-b")!;
        const open = body.hasAttribute("hidden");
        body.toggleAttribute("hidden", !open);
        h.setAttribute("aria-expanded", String(open));
        h.closest(".site")!.classList.toggle("open", open);
      } else {
        pick(id, "card");
        const s = pickedOf(id);
        if (s) map.flyTo(s.lat, s.lon);
      }
    }
  });

  // ---- layers: the colour view, the base, the overlays ----
  type Load = "idle" | "loading" | "ready" | "error";
  const raster = { yield: "idle" as Load, slope: "idle" as Load, cover: "idle" as Load };
  async function ensureYield(): Promise<void> {
    if (raster.yield !== "idle") return;
    raster.yield = "loading";
    note("Učitavamo kartu prinosa, oko 0,7 MB.");
    try {
      yieldBytes = await loadYieldBytes(data.rasterMeta);
      const img = await buildYieldImage(yieldBytes, data.rasterMeta);
      await map.setRaster("yield", img, overlays.yield);
      void map.setBase(baseMode);
      raster.yield = "ready";
      noteOff();
    } catch (err) {
      raster.yield = "error";
      note("Karta prinosa se nije učitala, šestouglovi i dalje rade.", 9000);
      console.error(err);
    }
  }
  async function ensureCover(): Promise<void> {
    if (raster.cover !== "idle") return;
    raster.cover = "loading";
    note("Učitavamo vrste zemljišta, oko 3 MB.");
    try {
      const tr = await ensureTerrain();
      const img = await buildCoverImage(tr.cover, data.rasterMeta);
      await map.setRaster("cover", img, overlays.cover);
      void map.setOverlays(overlays);
      raster.cover = "ready";
      noteOff();
    } catch (err) {
      raster.cover = "error";
      note("Vrste zemljišta se nisu učitale.", 9000);
      console.error(err);
    }
  }
  async function ensureSlope(): Promise<void> {
    if (raster.slope !== "idle") return;
    raster.slope = "loading";
    note("Učitavamo nagib terena, oko 3 MB.");
    try {
      const tr = await ensureTerrain();
      const img = await buildSlopeImage(tr.slope, data.rasterMeta);
      await map.setRaster("slope", img, overlays.slope);
      void map.setOverlays(overlays);
      raster.slope = "ready";
      noteOff();
    } catch (err) {
      raster.slope = "error";
      note("Nagib terena se nije učitao.", 9000);
      console.error(err);
    }
  }

  $("basesw").addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-base]");
    if (!b) return;
    baseMode = b.dataset.base as BaseMode;
    $("basesw").querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    void map.setBase(baseMode);
    note(`Podloga: ${BASE_CREDIT[baseMode]}.`, 3500);
  });
  const toggleOverlay = (b: HTMLElement): void => {
    const key = b.dataset.ov as keyof Overlays;
    overlays[key] = !overlays[key];
    root.querySelectorAll<HTMLElement>(`[data-ov="${key}"]`).forEach((x) => x.setAttribute("aria-pressed", String(overlays[key])));
    if (key === "slope" && overlays.slope) void ensureSlope();
    if (key === "cover" && overlays.cover) void ensureCover();
    if (key === "yield" && overlays.yield) void ensureYield();
    void map.setOverlays(overlays);
    // switching the cells back on plays the wave again from the selected place
    if (key === "lit" && overlays.lit) { const s = pickedOf(selectedId); if (s) sweep(s.lon, s.lat); }
    legend();
  };
  $("layers").addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-ov]");
    if (b) toggleOverlay(b);
  });
  $("viewsw").addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-ov]");
    if (b) toggleOverlay(b);
  });
  $("monthsel").addEventListener("change", () => {
    monthManual = true;
    renderMonths();
  });

  // ---- evidence block ----
  const v = data.validation.validation_summary;
  const val = data.validation;
  renderPv();
  $("kz-detail").append(kakoZnamo("solarni"));
  $("kz-proof").append(kakoZnamo("solarni"));
  $("valnums").innerHTML = `<div><b class="mono">${dec(v.mae_kwh_pct)} %</b><span>prosječno odstupanje</span></div>
    <div><b class="mono">${dec(v.max_abs_err_kwh_pct)} %</b><span>najveće odstupanje</span></div>
    <div><b class="mono">${v.n}</b><span>poznatih mjesta</span></div>
    <div><b class="mono">3,9 %</b><span>na 60 nezavisnih tačaka, najviše 11,2 %</span></div>`;
  $("valchart").innerHTML = validationSvg(val);
  $("valtext").textContent = explainModelAccuracy(v);
  $("valtable").innerHTML = `<table><thead><tr><th>Mjesto</th><th>PVGIS</th><th>Naš model</th><th>Razlika</th></tr></thead><tbody>${val.validation
    .map((r) => `<tr><td>${esc(r.name)}</td><td class="mono">${thou(r.pvgis_kwh_kwp)}</td><td class="mono">${thou(r.model_kwh_kwp)}</td><td class="mono">${r.err_kwh_pct > 0 ? "+" : ""}${dec(r.err_kwh_pct)} %</td></tr>`)
    .join("")}</tbody></table><p class="note">kWh po kWp godišnje. Model je podešen na 46 drugih tačaka, a ovih deset nije korišćeno za podešavanje. ${INDEPENDENT_CHECK}</p>`;
  $("monthsel").innerHTML = data.monthly.map((p) => `<option>${esc(p.name)}</option>`).join("");

  $("sources").innerHTML = [
    ["real", "stvarni podaci", "ESA WorldCover 10 m: vrsta zemljišta."],
    ["real", "stvarni podaci", "Copernicus DEM 30 m: nagib, strana terena, nadmorska visina i zasjenjenje terena."],
    ["real", "stvarni podaci", "OpenStreetMap: putevi, dalekovodi, trafostanice, naselja i zaštićena područja. Sloj je nepotpun."],
    ["est", "procjena", `Model prinosa za panel nagnut 30° prema jugu, gubici ${Math.round(cfg.model.system_loss * 100)} %, podešen na 46 tačaka i provjeren prema PVGIS-u.`],
    ["est", "procjena", "Snaga elektrane: 600 kWp po hektaru ravnog zemljišta, gruba pretpostavka."],
    ["real", "stvarni podaci", "Podloga karte: OpenFreeMap (OpenStreetMap) i satelitski mozaik Sentinel-2 cloudless, EOX. Učitava se s interneta, a naši slojevi rade i bez nje."],
  ]
    .map(([, , t]) => `<li><span>${t}</span></li>`)
    .join("");
  void showDataDate();
  const wl = cfg.site_score.weights;
  const wNames: Record<string, string> = { yield: "Proizvodnja", terrain: "Teren", landcover: "Vrsta zemljišta", road: "Blizina puta", grid: "Blizina mreže", settlement: "Udaljenost od naselja", size: "Veličina" };
  $("weights").innerHTML = Object.entries(wl)
    .map(([key, w]) => `<li><span>${wNames[key]}</span><div class="bar"><u style="width:${w * 100 * 2.6}%"></u></div><b class="mono">${Math.round(w * 100)} %</b></li>`)
    .join("");
  const sample = fs.cells.find((c) => isCandidate(c, cfg));
  if (sample) {
    const ex = explainSite(toPicked(restrictCell(sample, k), fs, cfg, false), names[sample.muni], 1);
    $("cantsee").innerHTML = ex.cannotSee.map((t) => `<li>${esc(t)}</li>`).join("");
  }

  recompute();
  setMode(opts ? "ground" : "roof");
  void ensureYield();
  // the composition fades in panel by panel (opacity and transform only)
  requestAnimationFrame(() => document.querySelector(".comp")?.classList.add("go"));
  if (import.meta.env.DEV) (window as unknown as { __sol: unknown }).__sol = { map: map.map, probe };
  void aspectName;
  void reduced;
}
