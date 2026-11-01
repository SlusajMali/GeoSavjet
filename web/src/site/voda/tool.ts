// The Voda tool: map, layer switches, municipality / lake / river pickers, the month-by-month chart of one lake,
// and the plain explanation. Everything is computed here in the browser from the files under public/data/water.
import { lakeState, type LakeSeries } from "../../analysis/water";
import { explainLake } from "../../explain/water";
import { renderChart, chartCaption } from "./chart";
import { loadWater, type LakeMeta, type WaterData } from "./data";
import { WaterMap, type LakeColour, type LayerKey } from "./map";
import {
  METRIC_LABEL, METRIC_LONG, STANDING_COLOUR, STANDING_ORDER, STANDING_SHORT, fmt, monthLabel, monthsOf, plural,
  readingAt, readingSentence, reasonText, type Metric, type Reading, type Standing,
} from "./model";

const $ = <T extends HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

const METRICS: Metric[] = ["ndci", "red", "ext"];
const METRIC_HINT: Record<Metric, string> = {
  ndci: "Odnos crvenog i crveno-rubnog kanala. Samo pokazatelj hlorofila-a, nije kalibrisan.",
  red: "Refleksija crvenog kanala nad vodom. Samo pokazatelj mutnoće, nije kalibrisan.",
  ext: "Koliki dio okvira oko jezera satelit vidi kao vodu, u km².",
};

interface LayerDef { key: LayerKey; label: string; chip: "real" | "est"; chipText: string; note: string; on: boolean }
const LAYERS: LayerDef[] = [
  { key: "lakes", label: "Praćena jezera", chip: "real", chipText: "stvarni podaci", note: "Sentinel-2, boja prati odabrani pokazatelj", on: true },
  { key: "occurrence", label: "Koliko je dugo voda tu", chip: "real", chipText: "stvarni podaci", note: "JRC, Landsat 1984 do 2021, ne današnje stanje", on: true },
  { key: "rivers", label: "Rijeke", chip: "real", chipText: "stvarni podaci", note: "OpenStreetMap, nepotpuno", on: true },
  { key: "streams", label: "Potoci", chip: "real", chipText: "stvarni podaci", note: "OpenStreetMap, nepotpuno, od većeg zuma", on: false },
  { key: "bodies", label: "Jezera i bare", chip: "real", chipText: "stvarni podaci", note: "OpenStreetMap, nepotpuno", on: true },
  { key: "reservoirs", label: "Akumulacije", chip: "real", chipText: "stvarni podaci", note: "OpenStreetMap, nepotpuno", on: true },
  { key: "wetlands", label: "Močvare", chip: "real", chipText: "stvarni podaci", note: "OpenStreetMap, nepotpuno", on: false },
  { key: "hydro", label: "Protok velikih tokova", chip: "est", chipText: "procjena", note: "HydroRIVERS, modelirani prosjek, debljina prati protok", on: false },
];

interface State {
  metric: Metric;
  month: string;
  muni: string;
  lake: string;
  river: string;
  range: "36" | "all";
}

export async function initTool(shell: { watch(root?: ParentNode): void; scrollTo(t: string | HTMLElement): void; lenis: { scrollTo(t: HTMLElement, o: { offset: number; duration: number }): void } | null }) {
  const root = $("#karta");
  const status = $("#tool-status");
  let data: WaterData;
  try {
    data = await loadWater();
  } catch (e) {
    status.hidden = false;
    status.textContent = `Podaci o vodama se nisu učitali (${(e as Error).message}). Osvježite stranicu ili pokušajte kasnije.`;
    return;
  }
  const { lakes, series, index, summary, boundaries } = data;
  const months = monthsOf([...series.values()]);
  const last = summary.to && months.includes(summary.to) ? summary.to : months[months.length - 1];
  const muniName = new Map(boundaries.features.map((f) => [f.properties.slug, f.properties.name]));
  const lakeOf = (id: string) => lakes.find((l) => l.id === id) as LakeMeta | undefined;
  const lakeMunis = (id: string) => index.lakeMunicipalities[id] ?? [];
  const lakesIn = (slug: string) => lakes.filter((l) => lakeMunis(l.id).includes(slug)).map((l) => l.id);
  const muniList = [...muniName.entries()].sort((a, b) => a[1].localeCompare(b[1], "bs"));

  const st: State = { metric: "ndci", month: last, muni: "", lake: "", river: "", range: "36" };

  // ---------------------------------------------------------------- markup of the dynamic parts
  const mapEl = $("#map");
  const map = new WaterMap(mapEl, boundaries, lakes, data.occ, {
    onLake: (id) => setLake(id, true),
    onRiver: (n) => setRiver(n),
    onMuni: (s) => setMuni(s),
  });

  $("#sel-muni").innerHTML = `<option value="">Cijela Crna Gora</option>` + muniList.map(([s, n]) => `<option value="${s}">${esc(n)}</option>`).join("");
  $("#sel-lake").innerHTML = `<option value="">Nijedno</option>` + lakes.map((l) => `<option value="${l.id}">${esc(l.label)}</option>`).join("");
  $("#layers").innerHTML = LAYERS.map((l) => `<li><label class="sw"><input type="checkbox" data-layer="${l.key}"${l.on ? " checked" : ""}><span class="box" aria-hidden="true"></span><span class="sw-t"><b>${l.label}</b><i>${l.note}</i></span><span class="chip sm ${l.chip}">${l.chipText}</span></label></li>`).join("");
  $("#metrics").innerHTML = METRICS.map((m) => `<button type="button" role="radio" class="seg-b" data-metric="${m}" aria-checked="${m === st.metric}">${METRIC_LABEL[m]}</button>`).join("");
  const slider = $<HTMLInputElement>("#month");
  slider.max = String(months.length - 1);
  slider.value = String(months.indexOf(st.month));
  $("#legend-sw").innerHTML = STANDING_ORDER.map((s) => `<li><span class="lg-box" style="background:${STANDING_COLOUR[s]}"></span><span data-lg="${s}"></span></li>`).join("") +
    `<li><span class="lg-box none"></span><span>nema poređenja ili vrijednosti</span></li>`;
  if (data.worst) $("#worst-tag").hidden = false;
  const NAMES: Record<string, string> = { buljarica: "Buljarica", bilecko: "Bilećko jezero" };
  $("#excluded").textContent = "Nisu obuhvaćeni: " + summary.excluded.map((x) => `${NAMES[x.id] ?? x.id}, ${x.reason.replace(/ Nije obuhvaćeno\.$/, "").replace(/^(.)/, (c) => c.toLowerCase())}`).join(" ");

  const riverSel = $<HTMLSelectElement>("#sel-river");
  const fillRivers = () => {
    const list = index.rivers.filter((r) => !st.muni || r.m.includes(st.muni));
    riverSel.innerHTML = `<option value="">Nijedna</option>` + list.map((r) => `<option value="${esc(r.n)}">${esc(r.n)} (${String(r.km).replace(".", ",")} km)</option>`).join("");
    riverSel.value = list.some((r) => r.n === st.river) ? st.river : "";
  };

  // ---------------------------------------------------------------- derived views
  const seriesOf = (id: string): LakeSeries | undefined => series.get(id);

  const standings = () => {
    const out = new Map<string, LakeColour & { r: Reading }>();
    for (const l of lakes) {
      const s = seriesOf(l.id);
      if (!s) continue;
      const r = readingAt(s, st.month, st.metric);
      const text = r.value === null ? `nema vrijednosti (${reasonText(r.reason)})` : r.standing === "nema_poredenja" ? `${fmt(st.metric, r.value)}, nema poređenja` : r.standing === "uobicajeno" ? `${fmt(st.metric, r.value)}, uobičajeno za ovo doba godine` : `${fmt(st.metric, r.value)}, ${STANDING_SHORT[st.metric][r.standing]} nego obično`;
      out.set(l.id, { standing: r.standing, text, r });
    }
    return out;
  };

  const drawLegend = () => {
    document.querySelectorAll<HTMLElement>("[data-lg]").forEach((e) => {
      const s = e.dataset.lg as Exclude<Standing, "nema_poredenja">;
      e.textContent = STANDING_SHORT[st.metric][s];
    });
    $("#legend-title").textContent = `${METRIC_LABEL[st.metric]}, ${monthLabel(st.month)}`;
  };

  const drawSummary = () => {
    const box = $("#muni-sum");
    if (!st.muni) {
      box.innerHTML = `<span>Cijela Crna Gora: ${plural(lakes.length - (data.worst ? 3 : 0), "praćeno jezero", "praćena jezera", "praćenih jezera")}. Izaberite opštinu da vidite samo njene vode.</span>`;
      return;
    }
    const s = index.municipalities[st.muni];
    const here = lakesIn(st.muni).map((id) => lakeOf(id)!.label);
    box.innerHTML = `<span><b>${esc(muniName.get(st.muni) ?? st.muni)}</b>: u OpenStreetMap-u ${String(s.rivers_km).replace(".", ",")} km rijeka, ${String(s.streams_km).replace(".", ",")} km potoka i ${plural(s.bodies, "vodno tijelo", "vodna tijela", "vodnih tijela")}. ${here.length ? `Praćena jezera: ${esc(here.join(", "))}.` : "Nema jezera među deset praćenih."}</span> <span class="chip sm est">procjena, OSM je nepotpun</span>`;
  };

  const drawFocus = () => {
    const host = $("#focus-body");
    const cols = standings();
    if (!st.lake) {
      host.innerHTML = `<p class="lead">Izaberite jezero na karti ili u izborniku, pa ćete vidjeti poređenje s njegovom vlastitom istorijom i koliko su podaci pouzdani. Ispod je pregled svih jezera za ${monthLabel(st.month)}</p>
      <ul class="ov" aria-label="Pregled jezera">${lakes.map((l) => {
        const c = cols.get(l.id)!;
        const r = c.r;
        const word = r.value === null ? `nema vrijednosti, ${reasonText(r.reason)}` : r.standing === "nema_poredenja" ? "nema poređenja, premalo istorije" : r.standing === "uobicajeno" ? "uobičajeno za ovo doba godine" : `${STANDING_SHORT[st.metric][r.standing]} nego obično`;
        const days = r.rec ? (st.metric === "ext" ? r.rec.sceneExt : r.rec.sceneNdci) : 0;
        return `<li><button type="button" class="ov-row" data-lake="${l.id}"><span class="lg-box${c.standing === "nema_poredenja" ? " none" : ""}" style="background:${c.standing === "nema_poredenja" ? "transparent" : STANDING_COLOUR[c.standing]}"></span><span class="ov-n">${esc(l.label)}<i>${esc(l.kind)}</i></span><span class="ov-v mono">${r.value === null ? "-" : fmt(st.metric, r.value)}</span><span class="ov-s">${esc(word)}</span><span class="ov-d mono">${days ? plural(days, "vedar dan", "vedra dana", "vedrih dana") : "bez vedrih dana"}</span></button></li>`;
      }).join("")}</ul>`;
      return;
    }
    const l = lakeOf(st.lake)!;
    const s = seriesOf(l.id)!;
    const ex = explainLake(lakeState(s), l.kind);
    const r = readingAt(s, st.month, st.metric);
    const real = (t: string) => `<span class="chip sm real">${t}</span>`;
    host.innerHTML = `<div class="fg">
      <div class="fg-a">
        <h3 class="fh">${esc(l.label)}</h3>
        <p class="fm mono">${esc(l.kind)}, ${esc(l.region)}, ${String(l.area_km2).replace(".", ",")} km² <span class="chip sm est">oblik obale: OSM</span></p>
        <h4>Izabrani mjesec</h4>
        <p class="fp">${esc(readingSentence(st.metric, r))} ${r.value !== null ? real("stvarni podaci") : ""} ${r.standing !== "nema_poredenja" && r.value !== null ? '<span class="chip sm est">procjena</span>' : ""}</p>
        <h4>Najnovije stanje</h4>
        <p class="fp"><b>${esc(ex.headline)}</b></p>
        <ul class="fl">${ex.lines.map((x) => `<li>${esc(x.text)} <span class="chip sm ${x.label === "stvarni podaci" ? "real" : "est"}">${x.label}</span></li>`).join("")}</ul>
      </div>
      <div class="fg-b">
        <h4>Koliko su podaci pouzdani</h4>
        <p class="fp">${esc(ex.confidence)}</p>
        ${ex.notes.length ? `<ul class="fl plain">${ex.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>` : ""}
        <h4>Šta satelit ne vidi na ovom jezeru</h4>
        <ul class="fl plain">${ex.cannotSee.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>
        <p class="fp disc">${esc(ex.disclaimer)}</p>
      </div></div>`;
  };

  // ---------------------------------------------------------------- chart strip
  const strip = $("#strip");
  const chartHost = $("#chart");
  const cap = $("#chart-cap");
  let hoverRead: Reading | null = null;
  const drawStrip = () => {
    const l = st.lake ? lakeOf(st.lake) : undefined;
    strip.hidden = !l;
    document.body.classList.toggle("has-lake", !!l);
    map.bottomPad = l ? 310 : 90;
    if (!l) return;
    const s = seriesOf(l.id)!;
    $("#strip-t").textContent = l.label;
    $("#strip-s").textContent = `${METRIC_LONG[st.metric]}, mjesečno`;
    const all = s.months.map((r) => r.m);
    let vis = all;
    if (st.range === "36") {
      vis = all.slice(-36);
      if (!vis.includes(st.month)) vis = all;
    }
    $("#range-36").setAttribute("aria-pressed", String(vis.length <= 36));
    $("#range-all").setAttribute("aria-pressed", String(vis.length > 36));
    renderChart(chartHost, {
      series: s, metric: st.metric, months: vis, selected: st.month,
      onPick: (m) => setMonth(m),
      onHover: (r) => { hoverRead = r; drawCaption(); },
    });
    drawCaption();
  };
  const drawCaption = () => {
    const l = st.lake ? lakeOf(st.lake) : undefined;
    if (!l) return;
    const r = hoverRead ?? readingAt(seriesOf(l.id)!, st.month, st.metric);
    cap.textContent = chartCaption(st.metric, r);
  };

  // ---------------------------------------------------------------- state changes
  const paintLakes = () => {
    const c = standings();
    map.setLakeColours(c);
    return c;
  };
  const render = (what: { colours?: boolean; focus?: boolean; strip?: boolean } = { colours: true, focus: true, strip: true }) => {
    if (what.colours) {
      paintLakes();
      drawLegend();
      $("#month-out").textContent = monthLabel(st.month);
      slider.value = String(months.indexOf(st.month));
      slider.setAttribute("aria-valuetext", monthLabel(st.month));
      $("#metric-hint").textContent = METRIC_HINT[st.metric];
      document.querySelectorAll<HTMLElement>(".seg-b").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.metric === st.metric)));
    }
    if (what.strip) drawStrip();
    if (what.focus) drawFocus();
  };

  function setMetric(m: Metric) { st.metric = m; render(); }
  function setMonth(m: string) { if (months.includes(m)) { st.month = m; hoverRead = null; render(); } }
  function setMuni(slug: string) {
    st.muni = slug;
    $<HTMLSelectElement>("#sel-muni").value = slug;
    if (st.river && slug) {
      const r = index.rivers.find((x) => x.n === st.river);
      if (r && !r.m.includes(slug)) setRiver("", false);
    }
    fillRivers();
    drawSummary();
    map.setMuni(slug, lakesIn(slug));
    if (st.lake && slug && !lakeMunis(st.lake).includes(slug)) setLake("", false);
  }
  function setLake(id: string, fly: boolean) {
    if (id && st.muni && !lakeMunis(id).includes(st.muni)) setMuni("");
    st.lake = id;
    st.range = "36";
    hoverRead = null;
    $<HTMLSelectElement>("#sel-lake").value = id;
    map.selectLake(id);
    render({ strip: true, focus: true });
    if (id && fly) {
      map.flyToLake(id);
      if (innerWidth <= 1000) {
        // on a phone the chart sits under the map: bring it into view
        const target = strip;
        setTimeout(() => (shell.lenis ? shell.lenis.scrollTo(target, { offset: -104, duration: 1.1 }) : target.scrollIntoView({ block: "start" })), 500);
      }
    }
  }
  function setRiver(name: string, fit = true) {
    st.river = name;
    riverSel.value = name;
    map.selectRiver(name, fit && name ? index.rivers.find((r) => r.n === name)?.bb : undefined);
  }

  // ---------------------------------------------------------------- wiring
  $("#metrics").addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-metric]");
    if (b) setMetric(b.dataset.metric as Metric);
  });
  slider.addEventListener("input", () => setMonth(months[Number(slider.value)]));
  $("#m-prev").addEventListener("click", () => setMonth(months[Math.max(0, months.indexOf(st.month) - 1)]));
  $("#m-next").addEventListener("click", () => setMonth(months[Math.min(months.length - 1, months.indexOf(st.month) + 1)]));
  $("#m-last").addEventListener("click", () => setMonth(last));
  $<HTMLSelectElement>("#sel-muni").addEventListener("change", (e) => setMuni((e.target as HTMLSelectElement).value));
  $<HTMLSelectElement>("#sel-lake").addEventListener("change", (e) => setLake((e.target as HTMLSelectElement).value, true));
  riverSel.addEventListener("change", () => setRiver(riverSel.value));
  $("#layers").addEventListener("change", (e) => {
    const t = e.target as HTMLInputElement;
    if (t.dataset.layer) map.setVisible(t.dataset.layer as LayerKey, t.checked);
  });
  $("#range-36").addEventListener("click", () => { st.range = "36"; drawStrip(); });
  $("#range-all").addEventListener("click", () => { st.range = "all"; drawStrip(); });
  $("#strip-x").addEventListener("click", () => setLake("", false));
  $("#z-in").addEventListener("click", () => map.zoomBy(1));
  $("#z-out").addEventListener("click", () => map.zoomBy(-1));
  $("#z-all").addEventListener("click", () => { setMuni(""); setLake("", false); setRiver("", false); });
  $("#focus-body").addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-lake]");
    if (b) { setLake(b.dataset.lake!, true); shell.scrollTo("#karta"); }
  });
  new ResizeObserver(() => { if (st.lake) drawStrip(); }).observe(chartHost);

  await map.ready;
  for (const l of LAYERS) map.setVisible(l.key, l.on);
  fillRivers();
  drawSummary();
  render();
  root.classList.add("ready");
  status.hidden = true;
  shell.watch(document);
  // test hook for screenshots: ?lake=pivsko&muni=pluzine&metric=ext&month=2024-08
  const q = new URLSearchParams(location.search);
  if (q.get("muni")) setMuni(q.get("muni")!);
  if (q.get("metric") && METRICS.includes(q.get("metric") as Metric)) setMetric(q.get("metric") as Metric);
  if (q.get("month")) setMonth(q.get("month")!);
  if (q.get("river")) setRiver(q.get("river")!);
  if (q.get("lake") && lakeOf(q.get("lake")!)) setLake(q.get("lake")!, true);
  q.get("layers")?.split(",").forEach((k) => {
    const box = document.querySelector<HTMLInputElement>(`[data-layer="${k}"]`);
    if (box) { box.checked = true; map.setVisible(k as LayerKey, true); }
  });
  if (q.get("debug") === "1") (window as unknown as { __voda: unknown }).__voda = { map: map.map, state: st, setLake, setMuni, setMetric, setMonth, setRiver };
  return { map, state: st };
}
