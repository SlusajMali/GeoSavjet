// The Solarni tool: builds the controls, runs the model on every change, draws the map and the result cards.
// All user-facing text is Bosnian (Latin, ijekavica). Numbers carry a label: stvarni podaci or procjena.
import { isCandidate, type SolarSite } from "../../analysis/solar";
import { explainModelAccuracy, explainSite } from "../../explain/solar";
import type { Shell } from "../shell";
import { animateSun, monthlySvg, sunPathSvg, validationSvg } from "./charts";
import { loadYieldBytes, type SolarData } from "./data";
import { SolarMap, type View } from "./map";
import {
  REASON_TEXT,
  defaultConstraints,
  evaluateAll,
  haversineM,
  pickTop,
  restrictCell,
  toPicked,
  type Constraints,
  type CoverKey,
  type Evaluation,
  type PickedSite,
  type Reason,
  type ScoredCell,
} from "./model";
import { SCORE_DOMAIN, YIELD_DOMAIN, rampCss } from "./ramp";
import { buildYieldImage } from "./yieldRaster";

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const thou = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
/** "šestougao / šestougla / šestouglova" for a count (nominative). */
const hexNom = (n: number) => (n % 10 === 1 && n % 100 !== 11 ? "šestougao" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? "šestougla" : "šestouglova");
/** Same after "od": genitive singular after a number ending in 1 (31 šestougla), else plural. */
const hexGen = (n: number) => (n % 10 === 1 && n % 100 !== 11 ? "šestougla" : "šestouglova");
const dec = (n: number, d = 1) => n.toFixed(d).replace(".", ",");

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
  read(k: Constraints): number;
  write(k: Constraints, v: number): void;
  show(v: number): string;
  hint?: string;
}

const SLIDERS: Record<string, SliderDef[]> = {
  teren: [
    { id: "slope", label: "Najveći nagib", min: 0, max: 15, step: 1, read: (k) => k.maxSlopeDeg, write: (k, v) => (k.maxSlopeDeg = v), show: (v) => `${v}°` },
    { id: "elev", label: "Najveća nadmorska visina", min: 0, max: 1800, step: 50, read: (k) => k.maxElevM, write: (k, v) => (k.maxElevM = v), show: (v) => `${thou(v)} m` },
  ],
  zemljiste: [
    { id: "area", label: "Najmanja pogodna površina", min: 3, max: 60, step: 1, read: (k) => k.minHa, write: (k, v) => (k.minHa = v), show: (v) => `${v} ha` },
  ],
  proizvodnja: [
    { id: "yield", label: "Najmanja godišnja proizvodnja", min: 1000, max: 1450, step: 10, read: (k) => k.minYield, write: (k, v) => (k.minYield = v), show: (v) => `${thou(v)} kWh po kWp`, hint: "Procjena modela za panel nagnut 30° prema jugu." },
    { id: "road", label: "Najdalji put", min: 100, max: 6500, step: 100, read: (k) => k.maxRoadM ?? 6500, write: (k, v) => (k.maxRoadM = v >= 6500 ? null : v), show: (v) => (v >= 6500 ? "bez ograničenja" : v >= 1000 ? `${dec(v / 1000)} km` : `${v} m`), hint: "Vazdušna udaljenost, ne po putu." },
    { id: "grid", label: "Najdalji dalekovod ili trafostanica", min: 250, max: 16500, step: 250, read: (k) => k.maxGridM ?? 16500, write: (k, v) => (k.maxGridM = v >= 16500 ? null : v), show: (v) => (v >= 16500 ? "bez ograničenja" : v >= 1000 ? `${dec(v / 1000)} km` : `${v} m`), hint: "Vazdušna udaljenost, ne po putu. Vidimo upisane vodove, ne i slobodnu snagu." },
  ],
};

function sliderHtml(d: SliderDef, k: Constraints): string {
  const v = d.read(k);
  return `<label class="sl" for="sl-${d.id}"><span class="sl-t">${d.label}</span><output id="out-${d.id}" class="mono">${d.show(v)}</output>
    <input id="sl-${d.id}" type="range" min="${d.min}" max="${d.max}" step="${d.step}" value="${v}" style="--p:${((v - d.min) / (d.max - d.min)) * 100}%">
    ${d.hint ? `<small>${d.hint}</small>` : ""}</label>`;
}

export function initSolarTool(data: SolarData, shell: Shell): void {
  const { fs, cfg } = data;
  const k = defaultConstraints();
  const names = fs.municipalities;
  const candidateIds = fs.cells.filter((c) => isCandidate(c, cfg)).map((c) => c.id);
  const byId = new Map(fs.cells.map((c) => [c.id, c]));

  // ---- hero chart ----
  $("sunpath").innerHTML = sunPathSvg(42.8);
  animateSun($("sunpath").querySelector("svg")!);

  // ---- controls ----
  const order = names.map((n, i) => ({ n, i })).sort((a, b) => a.n.localeCompare(b.n, "bs"));
  const coverBtns = COVERS.map((c) => `<button type="button" class="tg" data-cover="${c.k}" aria-pressed="${k.covers[c.k]}">${c.t}</button>`).join("");
  const compass = COMPASS.map((c) =>
    c.i < 0
      ? `<span class="cc" aria-hidden="true">+</span>`
      : `<button type="button" class="tg" data-aspect="${c.i}" aria-pressed="true" aria-label="${c.name}" title="${c.name}">${c.t}</button>`,
  ).join("");
  $("controls").innerHTML = `
    <fieldset>
      <legend>Gdje tražite</legend>
      <label class="field"><span>Opština</span>
        <select id="muni"><option value="">Cijela Crna Gora</option>${order.map((o) => `<option value="${o.i}">${esc(o.n)}</option>`).join("")}</select></label>
      <div class="field"><span>Vrsta mjesta</span>
        <div class="seg" role="group" aria-label="Vrsta mjesta">
          <button type="button" class="tg" aria-pressed="true">Zemljište, polje</button>
          <button type="button" class="tg" disabled title="Krovovi traže drugi model i podatke o zgradama">Krov, uskoro</button>
        </div></div>
    </fieldset>
    <fieldset>
      <legend>Teren</legend>
      ${SLIDERS.teren.map((d) => sliderHtml(d, k)).join("")}
      <div class="field"><span>Strane terena</span>
        <div class="compass" role="group" aria-label="Dozvoljene strane terena">${compass}</div>
        <small>Teren blaži od ${3}° prolazi bez obzira na stranu. Za panele je najbolja južna strana.</small></div>
    </fieldset>
    <fieldset>
      <legend>Zemljište</legend>
      ${SLIDERS.zemljiste.map((d) => sliderHtml(d, k)).join("")}
      <div class="field"><span>Vrste pokrivača, izvor ESA WorldCover</span><div class="tgs" role="group" aria-label="Dozvoljene vrste zemljišta">${coverBtns}</div>
        <small>Pogodna površina se računa samo na odabranim vrstama.</small></div>
      <button type="button" class="tg wide" id="prot" aria-pressed="true">Isključi zaštićena područja iz OSM-a</button>
      <small>Sloj je djelimičan, a provjera uzima centar šestougla.</small>
    </fieldset>
    <fieldset>
      <legend>Proizvodnja i mreža</legend>
      ${SLIDERS.proizvodnja.map((d) => sliderHtml(d, k)).join("")}
    </fieldset>
    <div class="actions"><button type="button" class="btn ghost" id="reset">Vrati početne vrijednosti</button></div>`;

  // ---- map chrome ----
  $("viewsw").innerHTML = `<button type="button" class="tg" data-view="score" aria-pressed="true">Ocjena mjesta</button>
    <button type="button" class="tg" data-view="yield" aria-pressed="false">Proizvodnja</button>
    <button type="button" class="tg" data-view="raster" aria-pressed="false">Prinos 100 m</button>`;

  const map = new SolarMap($("map"), data, { onPick: (id) => pick(id, "map") });
  new ResizeObserver(() => map.resize()).observe($("map"));

  const muniEl = $<HTMLSelectElement>("muni");
  let ev: Evaluation = { matching: [], failed: new Map() };
  let top: PickedSite[] = [];
  let scored = new Map<string, ScoredCell>();
  let selectedId: string | null = null;
  let monthManual = false;
  let raf = 0;

  // ---- legend ----
  const legend = () => {
    const v = map.currentView;
    const [lo, hi] = v === "yield" || v === "raster" ? YIELD_DOMAIN : SCORE_DOMAIN;
    const title = v === "score" ? "Ocjena mjesta od 0 do 100, procjena" : v === "yield" ? "Godišnja proizvodnja, kWh po kWp, procjena" : "Prinos po ćeliji od 100 m, kWh po kWp, procjena";
    const foot =
      v === "raster"
        ? "Cijela površina, bez obzira na vaše uslove. Pogled za krov, panel nagnut 30° prema jugu."
        : "Blijedo plavo: šestougao koji ne ispunjava vaše uslove. Narandžasto: odabrano mjesto.";
    $("legend").innerHTML = `<div class="lg-t">${title}</div>
      <div class="lg-bar" style="background:linear-gradient(90deg,${rampCss()})"></div>
      <div class="lg-l mono"><span>${v === "score" ? lo : thou(lo)}${v === "score" ? "" : " ili manje"}</span><span>${v === "score" ? hi + " ili više" : thou(hi) + " ili više"}</span></div>
      <p class="lg-f">${foot}</p>
      <div class="lg-o"><button type="button" class="tg" data-ov="grid" aria-pressed="false">Dalekovodi</button><button type="button" class="tg" data-ov="prot" aria-pressed="false">Zaštićena područja</button></div>`;
  };
  legend();

  // ---- compute and draw ----
  function recompute(): void {
    ev = evaluateAll(fs, cfg, k, data.protectedIds);
    top = pickTop(ev, fs, cfg, data.protectedIds);
    scored = new Map(ev.matching.map((s) => [s.cell.id, s]));
    if (!selectedId || (!scored.has(selectedId) && !ev.failed.has(selectedId))) selectedId = top[0]?.id ?? null;
    else if (!scored.has(selectedId) && !userPicked) selectedId = top[0]?.id ?? null;
    void map.setEvaluation(ev, candidateIds);
    void map.setTop(top, (id) => pick(id, "marker"));
    void map.select(selectedId);
    renderBar();
    renderResults();
    renderMonths();
  }
  let userPicked = false;
  const schedule = () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(recompute);
  };

  function inScope(id: string): boolean {
    return k.muni === null || byId.get(id)!.muni === k.muni;
  }

  function renderBar(): void {
    const inMuni = candidateIds.filter(inScope).length;
    const ha = ev.matching.reduce((s, m) => s + m.ha, 0);
    const n = ev.matching.length;
    const verb = n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? "ispunjavaju" : "ispunjava";
    $("mapbar").innerHTML = n
      ? `<span>Uslove ${verb}</span> <b class="mono">${thou(n)}</b> <span>od ${thou(inMuni)} ${hexGen(inMuni)}, oko ${thou(ha)} ha pogodnog zemljišta</span> <i class="chip real">stvarni podaci</i>`
      : `<span>Uslove ne ispunjava nijedan od ${thou(inMuni)} ${hexGen(inMuni)}</span>`;
  }

  // ---- result cards ----
  const placeName = (s: PickedSite) => {
    const muni = names[s.muni];
    return s.settlementName && s.settlementM < 5000 ? `${muni}, kod mjesta ${s.settlementName}` : `${muni}, ${dec(s.lat, 3)} N, ${dec(s.lon, 3)} E`;
  };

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
    const lines = ex.lines.map((l) => `<li><span class="chip ${l.label === "procjena" ? "est" : "real"}">${l.label}</span><span>${esc(l.text)}</span></li>`).join("");
    const head = rank ? `<span class="rk">${rank}</span>` : `<span class="rk x">+</span>`;
    return `<article class="site${open ? " open" : ""}" data-id="${s.id}">
      <button type="button" class="site-h" aria-expanded="${open}" data-site="${s.id}">
        ${head}<span class="site-n"><b>${esc(placeName(s))}</b><i class="mono">ocjena ${s.score} od 100, ${s.confidence === "niska" ? "niska" : "srednja"} pouzdanost</i></span>
      </button>
      <dl class="kpis">
        <div><dt>Snaga</dt><dd class="mono">${thou(s.kwp)} kWp</dd></div>
        <div><dt>Godišnje</dt><dd class="mono">${thou(s.mwhYear)} MWh</dd></div>
        <div><dt>Po kWp</dt><dd class="mono">${thou(s.kwhPerKwp)} kWh</dd></div>
        <div><dt>Zemljište</dt><dd class="mono">${Math.round(s.eligibleHa)} ha</dd></div>
      </dl>
      <p class="kp-n"><span class="chip est">procjena</span> Snaga je ${Math.round(s.eligibleHa)} ha puta 600 kWp po hektaru, godišnja energija je ta snaga puta proizvodnja po kWp.</p>
      <div class="site-b"${open ? "" : " hidden"}>
        <h4>Faktori ocjene</h4>
        <ul class="fx">${factorBars(s)}</ul>
        <h4>Činjenice o mjestu</h4>
        <ul class="ln2">${lines}</ul>
        ${s.inProtected ? `<p class="warn"><span class="chip est">procjena</span> Centar šestougla leži u zaštićenom području iz OSM-a. Provjerite status prije bilo kakvog planiranja.</p>` : ""}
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
    el.innerHTML = `<div class="pn-h"><h3>${top.length === 3 ? "Najbolja tri mjesta" : "Najbolja mjesta"}, ${esc(scope)}</h3><span class="chip est">procjena</span></div>
      <p class="note mono tmp">privremene težine, čeka potvrdu stručnjaka</p>
      ${top.length ? top.map((s, i) => siteCard(s, i + 1, s.id === selectedId)).join("") : emptyHtml()}
      ${top.length && top.length < 3 ? `<p class="note">${ev.matching.length <= top.length ? "Samo toliko šestouglova ispunjava uslove." : `Ostali šestouglovi koji ispunjavaju uslove (${thou(ev.matching.length - top.length)}) leže odmah uz ova mjesta, pa ih ne računamo kao posebna.`}</p>` : ""}
      ${extra}`;
    shell.watch(el);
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
    const s = top.find((t) => t.id === selectedId) ?? (selectedId && scored.get(selectedId) ? toPicked(scored.get(selectedId)!.cell, fs, cfg, false) : null);
    let place = data.monthly.find((p) => p.name === sel.value) ?? data.monthly[0];
    let note = "";
    if (s && !monthManual) {
      const n = nearestPlace(s.lat, s.lon);
      place = n.place;
      sel.value = place.name;
      note = `Najbliže mjesto s PVGIS serijom je ${esc(place.name)}, oko ${dec(n.km, 0)} km od odabranog mjesta (vazdušna udaljenost, ne po putu). `;
    }
    $("monthchart").innerHTML = monthlySvg(place);
    $("monthtext").innerHTML = `${note}Ukupno ${thou(place.E_y)} kWh po kWp godišnje. Ovo je PVGIS, evropski model zasnovan na satelitskim snimcima, a ne mjerenje, i ne vrijedi tačno za vašu parcelu.${s ? ` Naš model za odabrano mjesto: ${thou(s.kwhPerKwp)} kWh po kWp godišnje.` : ""}`;
  }

  // ---- selection ----
  function pick(id: string | null, from: "map" | "marker" | "card"): void {
    if (id === selectedId && from === "card") {
      return;
    }
    selectedId = id;
    userPicked = id !== null;
    void map.select(id);
    renderResults();
    renderMonths();
    if (id && from !== "card") {
      const card = $("results").querySelector<HTMLElement>(`[data-id="${id}"]`);
      if (card) {
        const r = card.getBoundingClientRect();
        if (r.top < 100 || r.bottom > innerHeight) shell.scrollTo(card);
      }
    }
  }

  // ---- events ----
  const controls = $("controls");
  controls.addEventListener("input", (e) => {
    const t = e.target as HTMLInputElement;
    if (t.type !== "range") return;
    const def = Object.values(SLIDERS).flat().find((d) => `sl-${d.id}` === t.id);
    if (!def) return;
    const v = Number(t.value);
    def.write(k, v);
    $(`out-${def.id}`).textContent = def.show(v);
    t.style.setProperty("--p", `${((v - def.min) / (def.max - def.min)) * 100}%`);
    schedule();
  });
  controls.addEventListener("click", (e) => {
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
      controls.querySelectorAll<HTMLInputElement>("input[type=range]").forEach((inp) => {
        const def = Object.values(SLIDERS).flat().find((x) => `sl-${x.id}` === inp.id)!;
        inp.value = String(def.read(k));
        inp.dispatchEvent(new Event("input", { bubbles: true }));
      });
      controls.querySelectorAll<HTMLButtonElement>("[data-aspect]").forEach((x) => x.setAttribute("aria-pressed", "true"));
      controls.querySelectorAll<HTMLButtonElement>("[data-cover]").forEach((x) => x.setAttribute("aria-pressed", "true"));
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

  $("results").addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    const fly = t.closest<HTMLElement>("[data-fly]");
    if (fly) {
      const c = byId.get(fly.dataset.fly!)!;
      const s = top.find((x) => x.id === c.id) ?? (scored.get(c.id) && toPicked(scored.get(c.id)!.cell, fs, cfg, false));
      if (s) map.flyTo(s.lat, s.lon);
      shell.scrollTo("#alat");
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
      } else pick(id, "card");
    }
  });

  const raster = { state: "idle" as "idle" | "loading" | "ready" | "error" };
  async function ensureRaster(): Promise<void> {
    if (raster.state !== "idle") return;
    raster.state = "loading";
    const note = $("mapnote");
    note.hidden = false;
    note.textContent = "Učitavam rastersku kartu prinosa, oko 0,7 MB.";
    try {
      const bytes = await loadYieldBytes(data.rasterMeta);
      const img = await buildYieldImage(bytes, data.rasterMeta);
      await map.setRaster(img);
      raster.state = "ready";
      note.hidden = true;
    } catch (err) {
      raster.state = "error";
      note.textContent = "Rasterska karta se nije učitala. Šestouglovi i dalje rade.";
      console.error(err);
    }
  }

  $("viewsw").addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-view]");
    if (!b) return;
    const v = b.dataset.view as View;
    $("viewsw").querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    void map.setView(v).then(legend);
    if (v === "raster") void ensureRaster();
    else if (raster.state === "loading") $("mapnote").hidden = false;
  });
  $("legend").addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-ov]");
    if (!b) return;
    b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true"));
    const on = (o: string) => $("legend").querySelector(`[data-ov="${o}"]`)!.getAttribute("aria-pressed") === "true";
    void map.setOverlays({ grid: on("grid"), protectedAreas: on("prot") });
  });
  $("monthsel").addEventListener("change", () => {
    monthManual = true;
    renderMonths();
  });

  // ---- evidence block ----
  const v = data.validation.validation_summary;
  const val = data.validation;
  $("valnums").innerHTML = `<div><b class="mono">${dec(v.mae_kwh_pct)} %</b><span>prosječno odstupanje</span></div>
    <div><b class="mono">${dec(v.max_abs_err_kwh_pct)} %</b><span>najveće odstupanje</span></div>
    <div><b class="mono">${v.n}</b><span>poznatih mjesta</span></div>`;
  $("valchart").innerHTML = validationSvg(val);
  $("valtext").textContent = explainModelAccuracy(v);
  $("valtable").innerHTML = `<table><thead><tr><th>Mjesto</th><th>PVGIS</th><th>Naš model</th><th>Razlika</th></tr></thead><tbody>${val.validation
    .map((r) => `<tr><td>${esc(r.name)}</td><td class="mono">${thou(r.pvgis_kwh_kwp)}</td><td class="mono">${thou(r.model_kwh_kwp)}</td><td class="mono">${r.err_kwh_pct > 0 ? "+" : ""}${dec(r.err_kwh_pct)} %</td></tr>`)
    .join("")}</tbody></table><p class="note">kWh po kWp godišnje. Model je podešen na 46 drugih tačaka, a ovih deset nije korišćeno za podešavanje.</p>`;
  $("monthsel").innerHTML = data.monthly.map((p) => `<option>${esc(p.name)}</option>`).join("");

  $("sources").innerHTML = [
    ["real", "stvarni podaci", "ESA WorldCover 10 m: vrsta zemljišta."],
    ["real", "stvarni podaci", "Copernicus DEM 30 m: nagib, strana terena, nadmorska visina i zasjenjenje terena."],
    ["real", "stvarni podaci", "OpenStreetMap: putevi, dalekovodi, trafostanice, naselja i zaštićena područja. Sloj je nepotpun."],
    ["est", "procjena", `Model prinosa za panel nagnut 30° prema jugu, gubici ${Math.round(cfg.model.system_loss * 100)} %, podešen na 46 tačaka i provjeren prema PVGIS-u.`],
    ["est", "procjena", "Snaga elektrane: 600 kWp po hektaru ravnog zemljišta, gruba pretpostavka."],
  ]
    .map(([c, l, t]) => `<li><span class="chip ${c}">${l}</span><span>${t}</span></li>`)
    .join("");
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

  void map.setView("score");
  recompute();
}
