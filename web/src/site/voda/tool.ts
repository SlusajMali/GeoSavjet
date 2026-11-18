// The Voda tool: one map, one panel, two honest questions (2026-11-18).
//   1. "Je li kupalište ispitano i kakva je ocjena?"  every beach, newest official Morsko dobro class, date, season history
//   2. "Vodostaj sada?"                                every ZHMS gauge, current level and temperature with time
// The Sentinel-2 monitoring of lakes, rivers and sea (monthly status against own history, chart, tiles, layers) stays in this file
// behind one toggle that is off by default and labelled "demo: procjena sa satelita, bez mjerenja na terenu". The "Javi opažanje" tab
// and the plain list tab are hidden, not removed (reachable only through the ?tab= test hook).
import { beachSummary, BATHING_CLASS } from "../../analysis/waterlive";
import { statusAt, type BodyType, type Metric, type Status } from "../../analysis/waterstatus";
import { CONFIDENCE_LABEL, DISCLAIMER, METRIC_NOTE, cannotSee, confidenceText, danaVedrih, runText, statusHeadline } from "../../explain/waterbody";
import { nearestBeach } from "../../analysis/watermarine";
import { namedWater, rainMonth, rainRecent, searchPlace, seaNow, seaToday, SEA_POINTS, type ApiResult, type OsmWater, type Place } from "./api";
import { ATTRIBUTION_SAT, ATTRIBUTION_VECTOR, SATELLITE_FIRST, preloadSatellite } from "./basemap";
import { chartCaption, renderChart } from "./chart";
import { loadWater, type Body, type RiverEntry, type WaterData } from "./data";
import { CATEGORIES, exportText, loadObservations, mailtoHref, makeObservation, saveObservations, type CategoryId } from "./feedback";
import { bboxOf, FIRST_PAD, MNE_ARR, WaterMap, type BodyColour, type LayerKey } from "./map";
import { METRIC_LABEL, METRIC_LONG, STANDING_COLOUR, STANDING_ORDER, STANDING_SHORT, fmt, monthLabel, monthLoc, monthsOf, plural, type Reading, type Standing } from "./model";
import { annualHtml } from "./annual";
import { BATH_COLOUR, Official, type QPoint } from "./official";

const $ = <T extends HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const comma = (n: number, d = 1) => n.toFixed(d).replace(".", ",");

type Kind = "all" | BodyType;
type Tab = "stanje" | "spisak" | "ne-vidi" | "javi";
type Mode = "kup" | "hid";
const MODES: { id: Mode; label: string; ask: string; ph: string }[] = [
  { id: "kup", label: "Kupališta", ask: "Je li kupalište ispitano i kakva je ocjena?", ph: "Ime kupališta ili opštine" },
  { id: "hid", label: "Vodostaj", ask: "Kolik je vodostaj sada?", ph: "Ime stanice ili vode" },
];
const KINDS: { id: Kind; label: string }[] = [{ id: "all", label: "Sve" }, { id: "lake", label: "Jezera" }, { id: "river", label: "Rijeke" }, { id: "sea", label: "More" }];
const TABS: { id: Tab; label: string }[] = [{ id: "stanje", label: "Stanje" }, { id: "spisak", label: "Spisak i mjesta" }, { id: "ne-vidi", label: "Šta satelit ne vidi" }, { id: "javi", label: "Javi opažanje" }];

interface LayerDef { key: LayerKey; label: string; chip: "real" | "est"; chipText: string; note: string; on: boolean }
const LAYERS: LayerDef[] = [
  { key: "monitored", label: "Praćene vode", chip: "est", chipText: "procjena, demo", note: "Sentinel-2, bez mjerenja na terenu, boja prati izabrani pokazatelj", on: false },
  { key: "occurrence", label: "Koliko je dugo voda tu", chip: "real", chipText: "stvarni podaci", note: "JRC, Landsat 1984 do 2021, ne današnje stanje", on: false },
  { key: "rivers", label: "Rijeke", chip: "real", chipText: "stvarni podaci", note: "OpenStreetMap, nepotpuno", on: true },
  { key: "streams", label: "Potoci", chip: "real", chipText: "stvarni podaci", note: "OpenStreetMap, od većeg zuma", on: false },
  { key: "bodies", label: "Jezera i bare", chip: "real", chipText: "stvarni podaci", note: "OpenStreetMap, nepotpuno", on: true },
  { key: "reservoirs", label: "Akumulacije", chip: "real", chipText: "stvarni podaci", note: "OpenStreetMap, nepotpuno", on: true },
  { key: "wetlands", label: "Močvare", chip: "real", chipText: "stvarni podaci", note: "OpenStreetMap, nepotpuno", on: false },
  { key: "hydro", label: "Protok velikih tokova", chip: "est", chipText: "procjena", note: "HydroRIVERS, modelirani prosjek", on: false },
];

interface State {
  mode: Mode;
  /** chosen beach (Morsko dobro id) or gauge (ZHMS code), "" = none */
  kup: string;
  hid: string;
  /** the satellite demo toggle */
  sat: boolean;
  metric: Metric;
  month: string;
  muni: string;
  kind: Kind;
  body: string;
  river: string;
  tab: Tab;
  range: "36" | "all";
  q: string;
}

type Shell = { watch(root?: ParentNode): void; scrollTo(t: string | HTMLElement): void; lenis: { scrollTo(t: HTMLElement, o: { offset: number; duration: number }): void } | null };

export async function initTool(shell: Shell, pulse: (x: number, y: number, s?: number) => void = () => undefined) {
  const status = $("#tool-status");
  // the satellite tiles of the first view start downloading now, while the water files load
  const mapBox = document.querySelector<HTMLElement>("#map");
  if (mapBox) preloadSatellite(MNE_ARR, mapBox.clientWidth, mapBox.clientHeight, FIRST_PAD);
  let data: WaterData;
  // official lab and live sources load beside the satellite files; if they fail, the satellite page still works
  const officialP = Official.load().catch(() => new Official());
  try {
    data = await loadWater();
  } catch (e) {
    status.hidden = false;
    status.textContent = `Podaci o vodama se nisu učitali (${(e as Error).message}). Osvježite stranicu ili pokušajte kasnije.`;
    return;
  }
  const { bodies, index, summary, boundaries } = data;
  const official = await officialP;
  if (official.lab) { const ann = document.getElementById("annual"); if (ann) { ann.innerHTML = annualHtml(official.lab); (ann.parentElement as HTMLElement).hidden = false; } }
  let news: string[] | null = null;
  void official.visitNews(summary.to).then((n) => { news = n; const el = document.getElementById("news"); if (el && n.length) { el.hidden = false; el.textContent = `Novo od vaše posljednje posjete: ${n.join("; ")}.`; } });
  const months = monthsOf(bodies.map((b) => b.series));
  const last = summary.to && months.includes(summary.to) ? summary.to : months[months.length - 1];
  const muniName = new Map(boundaries.features.map((f) => [f.properties.slug, f.properties.name]));
  const muniList = [...muniName.entries()].sort((a, b) => a[1].localeCompare(b[1], "bs"));
  const bodyOf = (id: string) => bodies.find((b) => b.id === id);
  const bodyOfRiver = (name: string) => bodies.find((b) => b.type === "river" && b.river === name);
  const st: State = { mode: "kup", kup: "", hid: "", sat: false, metric: "ndci", month: last, muni: "", kind: "all", body: "", river: "", tab: "stanje", range: "36", q: "" };
  const metricsFor = (b?: Body): Metric[] => (b && b.type !== "lake" ? ["ndci", "red"] : ["ndci", "red", "ext"]);
  const hasExt = bodies.some((b) => b.type === "lake");

  // "Podaci od": the newest clear satellite day in the data and the day the files were built
  const dmy = (iso: string) => {
    if (!iso) return "?";
    const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
    return d ? `${d}. ${m}. ${y}.` : m ? monthLabel(iso) : iso;
  };
  const lastDay = (summary.lakes ?? []).map((l) => l.lastClearDay).filter((x): x is string => !!x).sort().pop();
  const asOf = $("#as-of");
  // every date form here already ends with a full stop ("2. 11. 2026."), so no second one is added after it
  if (asOf) asOf.textContent = `Podaci od: ${lastDay ? `zadnji upotrebljiv satelitski snimak ${dmy(lastDay)}` : `zadnji mjesec ${monthLabel(summary.to)}`}${summary.generated ? `, datoteke izrađene ${dmy(summary.generated)}` : ""} Karta se ne osvježava sama u toku dana.`;

  // ---------------------------------------------------------------- static markup
  const mapEl = $("#map");
  let basemapState: string = "loading";
  const attr = $("#attr");
  const drawAttr = () => {
    const sat = map.satellite;
    attr.textContent = basemapState === "ok" || sat ? (sat ? ATTRIBUTION_SAT : ATTRIBUTION_VECTOR) : basemapState === "failed" ? "Podloga nije dostupna, prikazane su samo naše vode i granice." : "";
  };
  const map: WaterMap = new WaterMap(mapEl, boundaries, bodies, data.occ, {
    onBody: (id) => setBody(id, true),
    onRiver: (n) => setRiver(n),
    onMuni: (s) => setMuni(s),
    onPoint: (k, id) => setPoint(k, id, false),
  }, (s) => { basemapState = s; drawAttr(); });

  $("#kinds").innerHTML = MODES.map((k) => `<button type="button" role="radio" class="seg-b" data-mode="${k.id}" aria-checked="${k.id === st.mode}">${k.label}</button>`).join("");
  $("#ask").textContent = MODES[0].ask;
  $("#sel-muni").innerHTML = `<option value="">Cijela Crna Gora</option>` + muniList.map(([s, n]) => `<option value="${s}">${esc(n)}</option>`).join("");
  $("#layers").innerHTML = LAYERS.map((l) => `<li><label class="sw"><input type="checkbox" data-layer="${l.key}"${l.on ? " checked" : ""}><span class="box" aria-hidden="true"></span><span class="sw-t"><b>${l.label}</b><i>${l.note}</i></span><span class="chip sm ${l.chip}">${l.chipText}</span></label></li>`).join("");
  $("#legend-sw").innerHTML = STANDING_ORDER.map((s) => `<li><span class="lg-box" style="background:${STANDING_COLOUR[s]}"></span><span data-lg="${s}"></span></li>`).join("") + `<li><span class="lg-box none"></span><span>nema vrijednosti ili poređenja</span></li>`;
  const slider = $<HTMLInputElement>("#month");
  slider.max = String(months.length - 1);
  slider.value = String(months.indexOf(st.month));
  $("#tabs").innerHTML = TABS.map((t) => `<button type="button" role="tab" class="mini" id="tab-${t.id}" aria-controls="detail" data-tab="${t.id}" aria-selected="${t.id === st.tab}"${t.id === st.tab ? "" : ' tabindex="-1"'}>${t.label}</button>`).join("");
  $("#cannot").innerHTML = cannotSee("lake").slice(0, 2).concat(cannotSee("river").slice(0, 2), cannotSee("sea").slice(0, 2), cannotSee("sea").slice(3)).map((t) => `<li>${esc(t)}</li>`).join("");

  // ---------------------------------------------------------------- derived views
  const statusOf = (b: Body, metric = st.metric): Status => statusAt(b.series, st.month, metric);
  const word = (metric: Metric, s: Status) =>
    s.reading.value === null ? "nema snimka" : s.direction === "nema" ? "nema poređenja" : s.direction === "uobicajeno" ? "uobičajeno" : `${STANDING_SHORT[metric][s.reading.standing as Exclude<Standing, "nema_poredenja">]} nego obično`;

  const PENDING = "još nema satelitske serije";
  const wordB = (b: Body, metric = st.metric) => (b.pending ? PENDING : word(metric, statusOf(b, metric)));

  const colours = () => {
    const out = new Map<string, BodyColour>();
    for (const b of bodies) {
      const s = statusOf(b);
      const r = s.reading;
      const text = b.pending ? PENDING : r.value === null ? "nema snimka" : `${fmt(st.metric, r.value)}, ${word(st.metric, s)}`;
      out.set(b.id, { standing: r.standing, text });
    }
    return out;
  };

  const drawLegend = () => {
    document.querySelectorAll<HTMLElement>("[data-lg]").forEach((e) => { e.textContent = STANDING_SHORT[st.metric][e.dataset.lg as Exclude<Standing, "nema_poredenja">]; });
    $("#legend-title").textContent = `${METRIC_LABEL[st.metric]}, ${monthLabel(st.month)}`;
  };

  const inMuni = (b: Body) => !st.muni || b.m.includes(st.muni);
  const visibleBodies = () => {
    const q = st.q.trim().toLowerCase();
    return bodies.filter((b) => (st.kind === "all" || b.type === st.kind) && inMuni(b) && (!q || b.label.toLowerCase().includes(q) || b.region.toLowerCase().includes(q)));
  };
  const monitoredNames = new Set(bodies.filter((b) => b.river).map((b) => b.river!));
  const osmRivers = () => {
    const q = st.q.trim().toLowerCase();
    if (st.kind === "lake" || st.kind === "sea") return [] as RiverEntry[];
    if (st.kind === "all" && !st.muni && q.length < 2) return [];
    return index.rivers.filter((r) => !monitoredNames.has(r.n) && (!st.muni || r.m.includes(st.muni)) && (!q || r.n.toLowerCase().includes(q)));
  };

  // ---------------------------------------------------------------- list (panel C)
  let osmShown = 80;
  let live: { muni: string; res: ApiResult<OsmWater[]> | "loading" } | null = null;
  let placeRes: { q: string; res: ApiResult<Place[]> | "loading" } | null = null;
  const typeWord = (b: Body) => (b.type === "sea" ? "more uz opštinu" : b.type === "river" ? `rijeka${b.length_km ? `, ${comma(b.length_km)} km u OSM-u` : ""}` : b.kind);
  const bodyRow = (b: Body) => {
    const s = statusOf(b);
    const none = s.reading.standing === "nema_poredenja";
    return `<button type="button" class="row" data-body="${b.id}"${b.id === st.body ? ' aria-current="true"' : ""}><span class="lg-box${none ? " none" : ""}" style="background:${none ? "transparent" : STANDING_COLOUR[s.reading.standing]}"></span><b>${esc(b.label)}</b><i>${esc(typeWord(b))}, ${esc(wordB(b))}</i></button>`;
  };
  const drawListInner = () => {
    const vb = visibleBodies();
    const rv = osmRivers();
    const parts: string[] = [];
    if (placeRes) {
      const r = placeRes.res;
      parts.push(`<p class="lh">Mjesta (Photon, uživo)</p>`);
      if (r === "loading") parts.push(`<p class="note">Tražim...</p>`);
      else if (!r.ok) parts.push(`<p class="note">Traženje mjesta trenutno ne radi (${esc(r.why)}). Spisak voda iz naših datoteka radi dalje.</p>`);
      else if (!r.data.length) parts.push(`<p class="note">Nema rezultata u Crnoj Gori.</p>`);
      else parts.push(r.data.map((p, i) => `<button type="button" class="row osm" data-place="${i}"><span class="lg-box none"></span><b>${esc(p.name)}</b><i>${esc(p.detail || "mjesto")}</i></button>`).join(""));
    }
    const groups: Array<[string, Body[]]> = [["More", vb.filter((b) => b.type === "sea")], ["Jezera", vb.filter((b) => b.type === "lake")], ["Rijeke sa satelitskim pokazateljem", vb.filter((b) => b.type === "river")]];
    for (const [h, list] of groups) if (list.length) parts.push(`<p class="lh">${h} (${list.length})</p>${list.map(bodyRow).join("")}`);
    if (rv.length) {
      parts.push(`<p class="lh">Ostali tokovi iz OpenStreetMap-a (${rv.length}), samo tok bez pokazatelja</p>`);
      parts.push(rv.slice(0, osmShown).map((r) => `<button type="button" class="row osm" data-river="${esc(r.n)}"${r.n === st.river && !st.body ? ' aria-current="true"' : ""}><span class="lg-box none"></span><b>${esc(r.n)}</b><i>${r.t === "r" ? "rijeka" : "potok"}, ${comma(r.km)} km</i></button>`).join(""));
      if (rv.length > osmShown) parts.push(`<button type="button" class="mini" id="more-osm" style="margin:8px 6px">Prikaži još ${Math.min(120, rv.length - osmShown)}</button>`);
    }
    if (st.muni && st.kind !== "river" && st.kind !== "sea") {
      const l = live && live.muni === st.muni ? live.res : null;
      if (l === "loading") parts.push(`<p class="note">Učitavamo imenovana vodna tijela iz OpenStreetMap-a...</p>`);
      else if (l && l.ok) {
        const have = new Set(bodies.map((b) => b.label.toLowerCase()));
        const extra = l.data.filter((w) => !have.has(w.name.toLowerCase()));
        parts.push(`<p class="lh">Ostala imenovana vodna tijela, OSM uživo (${extra.length})</p>`);
        parts.push(extra.map((w, i) => `<button type="button" class="row osm" data-live="${i}"><span class="lg-box none"></span><b>${esc(w.name)}</b><i>${esc(w.kind)}, bez satelitskog pokazatelja</i></button>`).join("") || `<p class="note">Nema dodatnih imenovanih voda.</p>`);
      } else if (l && !l.ok) parts.push(`<p class="note">OpenStreetMap trenutno ne odgovara (${esc(l.why)}). Prikazano je ono što imamo u svojim datotekama.</p>`);
      else parts.push(`<button type="button" class="mini" id="load-live" style="margin:10px 6px">Dopuni imenovanim vodama iz OSM-a (uživo)</button>`);
    }
    if (!parts.length) parts.push(`<p class="note">Nema voda za ovaj izbor. Probajte drugu opštinu ili vrstu.</p>`);
    const host = document.getElementById("list");
    if (!host) return;
    const top = host.scrollTop;
    host.innerHTML = parts.join("");
    host.scrollTop = top;
  };
  /** a small line of the last 36 months of the chosen indicator, drawn from the real series (gaps stay gaps) */
  const spark = (b: Body) => {
    const ms = b.series.months.slice(-36);
    const vals = ms.map((r) => r[st.metric]);
    const nums = vals.filter((v): v is number => v !== null);
    // no line to draw: a dashed baseline keeps the tile height, the words under it already say why (the old 7 px svg text was unreadable)
    if (nums.length < 2) return `<svg viewBox="0 0 160 30" preserveAspectRatio="none" aria-hidden="true"><path class="spark-none" d="M1 24H159"/></svg>`;
    const lo = Math.min(...nums), hi = Math.max(...nums), rg = hi - lo || 1;
    const x = (i: number) => (i / (ms.length - 1)) * 158 + 1, y = (v: number) => 27 - ((v - lo) / rg) * 24;
    let d = "", pen = false, lastX = 0, lastY = 0;
    vals.forEach((v, i) => { if (v === null) { pen = false; return; } d += `${pen ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`; pen = true; lastX = x(i); lastY = y(v); });
    return `<svg viewBox="0 0 160 30" preserveAspectRatio="none" aria-hidden="true"><path class="spark" d="${d}"/><circle class="spark-now" cx="${lastX.toFixed(1)}" cy="${lastY.toFixed(1)}" r="2.2"/></svg>`;
  };
  const drawTiles = () => {
    const vb = visibleBodies();
    $("#tiles").innerHTML = vb.map((b) => {
      const s = statusOf(b);
      const none = s.reading.standing === "nema_poredenja";
      return `<button type="button" class="tile" data-body="${b.id}"${b.id === st.body ? ' aria-current="true"' : ""}><b>${esc(b.type === "sea" ? b.label.replace(/^More: /, "More, ") : b.label)}</b>${spark(b)}<span class="lg-box${none ? " none" : ""}" style="background:${none ? "transparent" : STANDING_COLOUR[s.reading.standing]}"></span><i>${esc(wordB(b))}</i></button>`;
    }).join("") || `<p class="note">Nema voda za ovaj izbor.</p>`;
    const ready = vb.filter((b) => !b.pending).length, wait = vb.length - ready;
    $("#list-sum").textContent = `${plural(ready, "praćena voda", "praćene vode", "praćenih voda")} sa satelitskim nizom${wait ? `, još ${wait} bez serije` : ""}${st.muni ? `, ${muniName.get(st.muni)}` : ""}${st.kind !== "all" ? `, samo ${KINDS.find((k) => k.id === st.kind)!.label.toLowerCase()}` : ""}`;
    const host = $("#tiles");
    const cur = host.querySelector<HTMLElement>("[aria-current]");
    if (cur) host.scrollLeft = Math.max(0, cur.offsetLeft - host.clientWidth / 2 + cur.offsetWidth / 2);
  };
  const drawList = () => { drawTiles(); drawListInner(); };

  // ---------------------------------------------------------------- detail (panel B)
  let ctxToken = 0;
  const bodyMuniText = (b: Body) => b.m.map((s) => muniName.get(s) ?? s).join(", ");
  const real = (t: string, cls = "real") => `<span class="chip sm ${cls}">${t}</span>`;

  const overviewHtml = () => {
    const tally = { gore: 0, dolje: 0, uobicajeno: 0, nema: 0 };
    for (const b of bodies) { if (b.pending) continue; const s = statusOf(b); if (s.reading.value === null) tally.nema++; else tally[s.direction === "nema" ? "nema" : s.direction]++; }
    const nl = bodies.filter((b) => b.type === "lake").length, nr = bodies.filter((b) => b.type === "river").length, ns = bodies.filter((b) => b.type === "sea").length;
    return `<p class="news" id="news"${news && news.length ? "" : " hidden"}>${news && news.length ? esc(`Novo od vaše posljednje posjete: ${news.join("; ")}.`) : ""}</p>
      <p class="empty-t">Izaberite jezero, rijeku ili more na karti ili u spisku. Za svaku vodu prikazujemo odvojeno laboratorijske nalaze, podatke uživo i satelitsku procjenu, kad postoje. U <b>${monthLoc(st.month)}</b> od ${bodies.length} praćenih voda (${nl} jezera, ${nr} tokova, ${ns} dijelova mora) ${tally.uobicajeno} je u uobičajenom rasponu za ovo doba godine, ${tally.gore} je više nego obično, ${tally.dolje} manje nego obično, a ${tally.nema} nema vrijednost za ovaj mjesec ili poređenje.${bodies.some((b) => b.pending) ? ` Za ${bodies.filter((b) => b.pending).length} voda satelitska serija još nije obrađena.` : ""}</p>
      <p class="disc">${esc(METRIC_NOTE[st.metric])} ${real("procjena sa satelita, bez mjerenja na terenu, demo", "est")}</p>`;
  };

  const osmRiverHtml = (name: string) => {
    const r = index.rivers.find((x) => x.n === name);
    if (!r) return overviewHtml();
    return `<header class="bh"><div><h2 class="bt">${esc(name)}</h2><p class="bm mono">${r.t === "r" ? "rijeka" : "potok"} · ${comma(r.km)} km u OpenStreetMap-u · ${esc(r.m.map((s) => muniName.get(s) ?? s).join(", "))}</p></div><button type="button" class="mini" data-act="close">Zatvori</button></header>
      <p class="stat">Za ovaj tok nema satelitskog pokazatelja.</p>
      <p class="empty-t">Tačka satelitskog snimka je 10 m, a ovaj tok je prema našim provjerama preuzak da bi se voda odvojila od obale i sjenke. Prikazan je samo njegov tok iz OpenStreetMap-a ${real("stvarni podaci")}, koji je volonterski i može imati rupe.</p>
      <div class="ctx" id="ctx"><p>Učitavamo padavine...</p></div>`;
  };

  const labDetails = (b: Body) => `<details class="more"><summary>Laboratorijski nalazi, detalji</summary>${official.labBlock(b.id, b.type, b.label)}</details>`;
  const pendingHtml = (b: Body) => `<header class="bh"><div><h2 class="bt">${esc(b.label)}</h2><p class="bm mono">${esc(typeWord(b))} · ${esc(bodyMuniText(b) || b.region)}</p></div><button type="button" class="mini" data-act="close">Zatvori</button></header>
      ${labDetails(b)}
      ${official.liveBlock(b.id, b.type)}
      <section class="ev ev-sat" aria-label="Satelit"><h3 class="ev-h">Satelit ${real("procjena sa satelita, bez mjerenja na terenu, demo", "est")}</h3>
      <p class="stat">Za ovu vodu još nema satelitske serije.</p>
      <p class="empty-t">Mjesečne vrijednosti za nju još nisu obrađene, pa ne prikazujemo ni grafikon ni poređenje s ranijim godinama. Nijedan broj nije izmišljen da bi se popunila praznina.</p>
      <div class="ctx" id="ctx"><p>Učitavamo kontekst (padavine)...</p></div></section>`;

  const bodyHtml = (b: Body) => {
    if (b.pending) return pendingHtml(b);
    const s = statusOf(b);
    const r = s.reading;
    const type = b.type;
    const size = type === "river" ? `${comma(b.length_km ?? 0)} km toka u OSM-u` : type === "sea" ? `obalna linija ${comma(b.coast_km ?? 0)} km` : `${comma(b.area_km2, b.area_km2 < 1 ? 2 : 1)} km²`;
    const caution = confidenceText(type, s).split("Razlog za oprez: ")[1];
    return `<header class="bh"><div><h2 class="bt">${esc(b.label)}</h2><p class="bm mono">${esc(typeWord(b))} · ${esc(bodyMuniText(b) || b.region)} · ${size}</p></div><button type="button" class="mini" data-act="close">Zatvori</button></header>
      ${labDetails(b)}
      ${official.liveBlock(b.id, b.type)}
      <section class="ev ev-sat" aria-label="Satelit"><h3 class="ev-h">Satelit ${real("procjena sa satelita, bez mjerenja na terenu, demo", "est")}</h3>
      <p class="stat">${esc(statusHeadline(type === "sea" ? "ovo more" : type === "river" ? "ovu rijeku" : "ovo jezero", st.metric, s))}</p>
      ${runText(s) ? `<p class="run">${esc(runText(s)!)}</p>` : ""}
      <div class="chart" id="chart"></div>
      <p class="chart-cap mono" id="chart-cap" aria-live="polite"></p>
      <p class="chart-note"><span class="key line"></span>mjesečna vrijednost, prekid znači da nema upotrebljivog snimka <span class="key band"></span>uobičajeni raspon, 10. do 90. percentil ranijih godina <span class="key pick"></span>izabrani mjesec <button type="button" class="mini" id="range-toggle" aria-pressed="${st.range === "all"}">${st.range === "all" ? "Zadnjih 36 mjeseci" : "Cijela istorija od 2019."}</button></p>
      <p class="conf"><b>Pouzdanost (procjena, demo): ${CONFIDENCE_LABEL[s.confidence]}.</b> ${r.value !== null ? `${esc(danaVedrih(s.obs))} u ovom mjesecu, ${plural(r.baselineN, "ranija vrijednost", "ranije vrijednosti", "ranijih vrijednosti")} za isto doba godine${s.cov !== null ? `, ${Math.round(s.cov * 100)} % površine vidljivo` : ""}.` : ""}</p>
      ${caution ? `<p class="conf">Razlog za oprez: ${esc(caution)}</p>` : ""}
      <div class="ctx" id="ctx"><p>Učitavamo kontekst (padavine)...</p></div>
      <p class="disc">${esc(METRIC_NOTE[st.metric])}</p></section>`;
  };

  const neVidiHtml = (b?: Body) => {
    const type: BodyType = b?.type ?? "lake";
    return `<p class="stat">${b ? `Šta satelit ne vidi: ${esc(b.label)}` : "Šta satelit ne vidi"}</p>
      <ul class="fl">${cannotSee(type).map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
      <p class="disc">${esc(DISCLAIMER)}</p>`;
  };

  // ---- Javi opažanje (demo, browser only)
  let observations = loadObservations();
  let formMsg = { text: "", bad: false };
  const javiHtml = (b?: Body) => {
    const opts = bodies.map((x) => `<option value="${x.id}"${x.id === (b?.id ?? st.body) ? " selected" : ""}>${esc(x.label)}</option>`).join("");
    const list = observations.map((o) => `<li><span><b>${esc(o.bodyLabel)}</b>, ${monthLabel(o.month)}${CATEGORIES.find((c) => c.id === o.category) ? `, ${CATEGORIES.find((c) => c.id === o.category)!.label}` : ""}<br>${esc(o.text)}</span><button type="button" class="mini" data-del="${o.id}">Obriši</button></li>`).join("");
    return `<p class="demo-t"><span class="chip sm demo">demo</span> Još nema servera: opažanje ostaje samo u vašem pregledaču, a vi ga možete kopirati ili poslati mejlom projektu. Nije laboratorijski nalaz i ne provjerava se.</p>
      <form class="form" id="obs-form" autocomplete="off">
        <div class="two"><div><label for="o-body">Voda</label><select id="o-body"><option value="">Izaberite...</option>${opts}</select></div>
        <div><label for="o-month">Mjesec</label><input id="o-month" type="month" min="2019-01" max="${last}" value="${st.month}"></div></div>
        <div><label for="o-cat">Vrsta opažanja (nije obavezno)</label><select id="o-cat"><option value="">bez vrste</option>${CATEGORIES.map((c) => `<option value="${c.id}">${c.label}</option>`).join("")}</select></div>
        <div><label for="o-text">Šta ste vidjeli</label><textarea id="o-text" maxlength="600" placeholder="Opišite vodu, mjesto i vrijeme, bez ličnih podataka."></textarea></div>
        <div class="btns"><button class="btn" type="submit">Sačuvaj u pregledaču</button></div>
        <p class="msg${formMsg.bad ? " bad" : ""}" role="status" id="o-msg">${esc(formMsg.text)}</p>
      </form>
      ${observations.length ? `<h3 class="stat" style="margin-top:12px">Vaša opažanja (${observations.length})</h3><ul class="obs">${list}</ul>
      <div class="btns" style="margin-top:10px"><button type="button" class="mini" id="o-copy">Kopiraj tekst</button><a class="mini" id="o-mail" href="${esc(mailtoHref(observations))}">Otvori u mejlu</a></div>` : ""}`;
  };

  // The detail panel is rebuilt as HTML on every change. Keyboard focus inside it (the chart moved with arrow keys, the range toggle,
  // a beach) used to fall back to <body> after each rebuild; it is put back on the same control, or on the selected tab if that is gone.
  const focusKey = (host: HTMLElement): string | null => {
    const a = document.activeElement as HTMLElement | null;
    if (!a || a === host || !host.contains(a)) return null;
    if (a.id) return `#${CSS.escape(a.id)}`;
    if (a.classList.contains("chart-svg")) return ".chart-svg";
    for (const k of ["beach", "body", "river", "del", "act"]) if (a.dataset[k] !== undefined) return `[data-${k}="${CSS.escape(a.dataset[k]!)}"]`;
    return "";
  };
  const drawDetail = () => {
    const host = $("#detail");
    const key = focusKey(host);
    drawDetailInner(host);
    if (key === null) return;
    const el = (key && host.querySelector<HTMLElement>(key)) || document.querySelector<HTMLElement>("#tabs [aria-selected=true]");
    el?.focus({ preventScroll: true });
  };
  const drawDetailInner = (host: HTMLElement) => {
    const b = st.body ? bodyOf(st.body) : undefined;
    document.querySelectorAll<HTMLElement>("[data-tab]").forEach((t) => { const on = t.dataset.tab === st.tab; t.setAttribute("aria-selected", String(on)); if (on) t.removeAttribute("tabindex"); else t.tabIndex = -1; });
    host.setAttribute("aria-labelledby", `tab-${st.tab}`);
    if (st.tab === "spisak") { host.innerHTML = `<div id="list"></div>`; drawListInner(); return; }
    if (st.tab === "ne-vidi") { host.innerHTML = neVidiHtml(b); return; }
    if (st.tab === "javi") { host.innerHTML = javiHtml(b); return; }
    if (st.kup) { void showBeach(host, st.kup); return; }
    if (st.hid) { showGauge(host, st.hid); return; }
    if (!b && !st.river && !st.sat) { host.innerHTML = askHtml(); void fillAsk(host); return; }
    host.innerHTML = b ? bodyHtml(b) : st.river ? osmRiverHtml(st.river) : overviewHtml();
    if (b && !b.pending) drawChart(b);
    if (b) fillOfficial(b, host);
    const c = b ? { lon: b.centre[0], lat: b.centre[1], sea: b.type === "sea", id: b.id } : st.river ? riverCentre(st.river) : null;
    if (c) void loadContext(c);
  };
  // ---- the two questions
  let pts = new Map<string, QPoint>();
  const clsLabel = (c: number) => BATHING_CLASS[c] ?? "nepoznata ocjena";
  const askHtml = () => st.mode === "kup"
    ? `<p class="empty-t"><b>${MODES[0].ask}</b> Izaberite kupalište na karti ili ukucajte njegovo ime. Pokazujemo samo službenu ocjenu JP Morsko dobro i datum uzorkovanja ${real("stvarni podaci")}.</p><div id="ask-sum"><p class="ev-wait">Učitavamo...</p></div><div id="ask-list"></div>`
    : `<p class="empty-t"><b>${MODES[1].ask}</b> Izaberite stanicu na karti ili u spisku. Pokazujemo zadnje očitanje ZHMS-a i njegovo vrijeme ${real("operativni, nekontrolisani podaci ZHMS", "live")}.</p><div id="ask-list"></div>`;
  const fillAsk = async (host: HTMLElement) => {
    const q = st.q.trim().toLowerCase();
    const list = host.querySelector<HTMLElement>("#ask-list")!;
    if (st.mode === "hid") {
      const rows = Object.entries(official.links?.stations ?? {})
        .filter(([, s]) => !q || s.name.toLowerCase().includes(q) || s.water.toLowerCase().includes(q))
        .sort((a, b) => a[1].water.localeCompare(b[1].water, "bs") || a[1].name.localeCompare(b[1].name, "bs"));
      list.innerHTML = rows.map(([c, s]) => `<button type="button" class="row osm" data-pt="hid:${esc(c)}"><span class="lg-box none"></span><b>${esc(s.name)}</b><i>${esc(s.water)}</i></button>`).join("") || `<p class="note">Nema stanice za ovaj upit.</p>`;
      return;
    }
    const sum = host.querySelector<HTMLElement>("#ask-sum")!;
    const html = await official.bathingOverview();
    if (!host.isConnected) return;
    sum.innerHTML = html;
    const bath = await official.loadBathing();
    if (!bath || !host.isConnected) return;
    if (q.length < 2) { list.innerHTML = `<p class="note">Ukucajte barem dva slova imena kupališta ili opštine.</p>`; return; }
    const today = new Date().toISOString().slice(0, 10);
    const hits = bath.beaches.filter((x) => `${x.name} ${x.muni} ${x.plaza ?? ""}`.toLowerCase().includes(q)).sort((a, b) => a.muni.localeCompare(b.muni, "bs") || a.name.localeCompare(b.name, "bs"));
    list.innerHTML = hits.slice(0, 15).map((x) => {
      const l = beachSummary(bath, x.id, today).latest;
      return `<button type="button" class="row osm" data-pt="kup:${x.id}"><span class="lg-box${l ? "" : " none"}" style="background:${l ? BATH_COLOUR[l.cls] : "transparent"}"></span><b>${esc(x.name || "kupalište bez imena")}</b><i>${esc(x.muni)}, ${l ? `${esc(clsLabel(l.cls))}, ${l.date.slice(8, 10)}. ${Number(l.date.slice(5, 7))}. ${l.date.slice(0, 4)}.` : "nema objavljenog rezultata"}</i></button>`;
    }).join("") + (hits.length > 15 ? `<p class="note">Još ${hits.length - 15}, suzite pretragu.</p>` : "") || `<p class="note">Nema kupališta za ovaj upit.</p>`;
  };
  const showBeach = async (host: HTMLElement, id: string) => {
    host.innerHTML = `<p class="ev-wait">Učitavamo ocjenu kupališta...</p>`;
    const html = await official.beachCard(Number(id));
    if (st.kup !== id || !host.isConnected) return;
    host.innerHTML = html;
    const p = pts.get(`kup:${id}`);
    if (p) void fillSea(host, p.lonlat, id);
  };
  /** Sea temperature and waves now, from the Open-Meteo Marine model. Always labelled procjena (model). */
  const fillSea = async (host: HTMLElement, [lon, lat]: [number, number], id: string) => {
    const r = await seaToday(lon, lat);
    const el = host.querySelector<HTMLElement>("#sea-now");
    if (!el || st.kup !== id) return;
    el.innerHTML = r.ok
      ? `<h4>More danas ${real("procjena (model)", "est")}</h4><p class="stat">${r.data.sst !== null ? `Temperatura mora <b>${comma(r.data.sst)} °C</b>` : "Temperatura mora nema podatka"}${r.data.wave !== null ? `, visina talasa <b>${comma(r.data.wave)} m</b>` : ""}${r.data.waveDayMax !== null && r.data.wave !== null && r.data.waveDayMax > r.data.wave ? ` (danas do ${comma(r.data.waveDayMax)} m)` : ""}.</p><p class="src">Izvor: Open-Meteo Marine (CC BY 4.0), model s mrežom od oko 5 km za sat ${r.data.at.slice(11, 16)}. Ovo nije mjerenje na plaži.</p>`
      : `<h4>More danas</h4><p class="note">Temperatura mora i talasi trenutno nisu dostupni (${esc(r.why)}).</p>`;
  };
  const nearMsg = (t: string) => { $("#near-msg").textContent = t; };
  /** Nearest beach to the visitor (straight line). The position is used once, in memory, and never stored or sent anywhere by us. */
  const locate = (): Promise<boolean> => new Promise((done) => {
    if (!navigator.geolocation) { nearMsg("Ovaj pregledač ne daje lokaciju."); return done(false); }
    navigator.geolocation.getCurrentPosition(async (pos) => {
      const bath = await official.loadBathing();
      const n = bath ? nearestBeach(bath.beaches, pos.coords.longitude, pos.coords.latitude) : null;
      if (!n) { nearMsg("Nijedno kupalište nije nađeno."); return done(false); }
      setPoint("kup", String(n.beach.id), true);
      nearMsg(`Najbliže kupalište je ${comma(n.km, n.km < 10 ? 1 : 0)} km daleko, vazdušnom linijom.${n.km > 100 ? " Niste u blizini crnogorske obale, pa je to samo najbliže kupalište." : ""} Lokaciju ne čuvamo.`);
      done(true);
    }, () => { nearMsg("Lokacija nije dostupna ili nije dopuštena, pa je prikazano kupalište u Budvi."); done(false); }, { timeout: 8000, maximumAge: 600_000 });
  });
  /** First beach shown: the nearest one when the browser already allows location, else Slovenska plaža 03 in Budva. */
  const pickStart = async () => {
    let granted = false;
    try { granted = (await navigator.permissions.query({ name: "geolocation" })).state === "granted"; } catch { /* no Permissions API */ }
    if (granted && (await locate())) return;
    const id = pts.has("kup:28") ? "28" : [...pts.values()].find((p) => p.kind === "kup")?.id;
    if (id && !st.kup) setPoint("kup", id, true);
  };
  const showGauge = (host: HTMLElement, code: string) => {
    const bid = official.bodiesOfGauge(code)[0];
    const bd = bid ? bodyOf(bid) : undefined;
    host.innerHTML = official.gaugeCard(code, bd ? official.labBlock(bd.id, bd.type, bd.label) : "");
    void official.fillHydro(host);
  };
  function setPoint(kind: Mode, id: string, fly: boolean) {
    if (st.mode !== kind) setMode(kind);
    st.kup = kind === "kup" ? id : "";
    st.hid = kind === "hid" ? id : "";
    if (id) { st.body = ""; st.river = ""; map.selectBody(""); map.selectRiver("", undefined); map.setOfficial([]); }
    const p = pts.get(`${kind}:${id}`);
    map.selectPoint(id ? `${kind}:${id}` : "", id && fly ? p?.lonlat : undefined);
    if (p) { const [x, y] = map.clientPoint(p.lonlat[0], p.lonlat[1]); ripple(x, y, 1.2); }
    drawDetail();
    if (id && innerWidth <= 1000) setTimeout(() => ($("#pb") as HTMLElement).scrollIntoView({ block: "start", behavior: "smooth" }), 300);
  }
  function setMode(m: Mode) {
    st.mode = m;
    st.kup = ""; st.hid = "";
    document.querySelectorAll<HTMLElement>("[data-mode]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.mode === m)));
    const def = MODES.find((x) => x.id === m)!;
    $("#ask").textContent = def.ask;
    $<HTMLInputElement>("#q").placeholder = def.ph;
    map.setMode(m);
    map.selectPoint("");
    drawDetail();
  }
  function setSat(on: boolean) {
    st.sat = on;
    $("#stage").classList.toggle("sat-on", on);
    $<HTMLInputElement>("#sat-on").checked = on;
    map.setVisible("monitored", on);
    const box = document.querySelector<HTMLInputElement>('[data-layer="monitored"]');
    if (box) box.checked = on;
    if (!on && st.body) setBody("", false);
    else { refresh(); if (on) shell.watch(document); }
  }

  const riverCentre = (name: string) => {
    const r = index.rivers.find((x) => x.n === name)!;
    return { lon: (r.bb[0] + r.bb[2]) / 2, lat: (r.bb[1] + r.bb[3]) / 2, sea: false, id: name };
  };

  /** async parts of the Laboratorija and Uživo blocks, plus the official points on the map */
  const drawOfficialPoints = (b: Body | undefined) => map.setOfficial(b ? official.points(b.id).filter((p) => p.kind === "lab") : []);
  const fillOfficial = (b: Body, host: HTMLElement) => {
    void official.fillHydro(host);
    const bath = host.querySelector<HTMLElement>("#bath");
    if (bath) void official.fillBathing(bath, bath.dataset.muni!).then(() => { if (st.body === b.id) drawOfficialPoints(b); });
    drawOfficialPoints(b);
  };

  let hoverRead: Reading | null = null;
  const drawChart = (b: Body) => {
    const host = document.getElementById("chart");
    if (!host) return;
    const all = b.series.months.map((r) => r.m);
    let vis = all;
    if (st.range === "36") { vis = all.slice(-36); if (!vis.includes(st.month)) vis = all; }
    renderChart(host, {
      series: b.series, metric: st.metric, months: vis, selected: st.month, height: 150,
      onPick: (m) => setMonth(m),
      onHover: (r) => { hoverRead = r; drawCaption(b); },
    });
    drawCaption(b);
  };
  const drawCaption = (b: Body) => {
    const el = document.getElementById("chart-cap");
    if (el) el.textContent = hoverRead ? chartCaption(st.metric, hoverRead) : chartCaption(st.metric, statusOf(b).reading);
  };

  /** Context from free web APIs. Never blocks, never changes the satellite status, always labelled with its source. */
  async function loadContext(c: { lon: number; lat: number; sea: boolean; id: string }) {
    const token = ++ctxToken;
    const month = st.month;
    const put = (html: string) => { if (token === ctxToken) { const el = document.getElementById("ctx"); if (el) el.innerHTML = html; } };
    const calm = (what: string, why: string) => `<p>${what}: trenutno nije dostupno (${esc(why)}). Satelitski podaci iznad rade i bez toga.</p>`;
    const pt = c.sea ? (SEA_POINTS[c.id] ?? [c.lon, c.lat]) : [c.lon, c.lat];
    const [rain, rainM, sea] = await Promise.all([rainRecent(c.lon, c.lat), rainMonth(c.lon, c.lat, month), c.sea ? seaNow(pt[0], pt[1]) : Promise.resolve(null)]);
    const parts: string[] = [];
    if (sea && token === ctxToken) {
      const el = document.getElementById("live-sea");
      if (el) el.innerHTML = sea.ok
        ? `<p class="sub-h">Open-Meteo Marine ${real("procjena (model)", "est")}</p><p>Temperatura površine mora ${sea.data.sst !== null ? `<b>${comma(sea.data.sst)} °C</b>` : "nema podatka"} (prosjek zadnjih 7 dana)${sea.data.waveMax !== null ? `, najveći talas <b>${comma(sea.data.waveMax)} m</b>` : ""}.<span class="src">Izvor: Open-Meteo Marine (CC BY 4.0), najbliža tačka u modelu (mreža oko 5 km), ${dmy(sea.data.from)} do ${dmy(sea.data.to)} Ovo je model, nije mjerenje na plaži.</span></p>`
        : `<p>Temperatura mora (Open-Meteo, model): trenutno nije dostupno (${esc(sea.why)}).</p>`;
    }
    parts.push(rain.ok
      ? `<p>Padavine u zadnjih ${rain.data.days} dana: <b>${comma(rain.data.mm)} mm</b>. ${real("uživo, model", "live")}<span class="src">Izvor: Open-Meteo, ${dmy(rain.data.from)} do ${dmy(rain.data.to)}</span></p>`
      : calm("Padavine zadnjih dana", rain.why));
    if (rainM.ok) parts.push(`<p>Padavine u ${monthLoc(month)}: <b>${comma(rainM.data.mm, 0)} mm</b>. Jaka kiša može biti jedan od razloga više mutnoće, ali satelit to ne razdvaja od drugih uzroka. ${real("model", "est")}<span class="src">Izvor: Open-Meteo Archive.</span></p>`);
    else parts.push(calm(`Padavine u ${monthLoc(month)}`, rainM.why));
    put(parts.join(""));
  }

  // ---------------------------------------------------------------- state changes
  const paint = () => {
    map.setBodyColours(colours());
    drawLegend();
    $("#month-out").textContent = monthLabel(st.month);
    slider.value = String(months.indexOf(st.month));
    slider.setAttribute("aria-valuetext", monthLabel(st.month));
    const allowed = metricsFor(st.body ? bodyOf(st.body) : undefined);
    $("#metrics").innerHTML = (hasExt ? (["ndci", "red", "ext"] as Metric[]) : (["ndci", "red"] as Metric[])).map((m) => `<button type="button" role="radio" class="seg-b" data-metric="${m}" aria-checked="${m === st.metric}"${allowed.includes(m) ? "" : " disabled"}>${m === "ndci" ? "Hlorofil" : m === "red" ? "Mutnoća" : "Površina"}</button>`).join("");
    $("#metrics").title = METRIC_LONG[st.metric];
  };
  const refresh = (what: { list?: boolean; detail?: boolean } = { list: true, detail: true }) => {
    paint();
    if (what.list) drawTiles();
    if (what.detail) drawDetail();
  };

  const ripple = (x?: number, y?: number, k = 1) => { if (x !== undefined && y !== undefined) pulse(x, y, k); };
  const thumb = (): [number, number] => { const r = slider.getBoundingClientRect(); return [r.left + (r.width * months.indexOf(st.month)) / Math.max(1, months.length - 1), r.top + r.height / 2]; };
  function setMetric(m: Metric) { st.metric = m; refresh(); const r = $("#metrics").getBoundingClientRect(); ripple(r.left + r.width / 2, r.top, 0.8); }
  function setMonth(m: string) { if (months.includes(m)) { st.month = m; hoverRead = null; refresh(); ripple(...thumb(), 0.6); } }
  function setKind(k: Kind) {
    st.kind = k;
    document.querySelectorAll<HTMLElement>("[data-kind]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.kind === k)));
    osmShown = 80;
    drawList();
  }
  function setMuni(slug: string) {
    // an unknown slug (a stale link or the ?muni= test hook) means the whole country, it must not throw
    const mf = slug ? boundaries.features.find((x) => x.properties.slug === slug) : undefined;
    if (!mf) slug = "";
    st.muni = slug;
    $<HTMLSelectElement>("#sel-muni").value = slug;
    osmShown = 80;
    map.setMuni(slug, bodies.filter(inMuni).map((b) => b.id));
    if (mf) { const bb = bboxOf(mf); ripple(...map.clientPoint((bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2), 1.2); }
    if (st.body && slug && !bodyOf(st.body)!.m.includes(slug)) setBody("", false);
    live = null;
    drawList();
  }
  function setBody(id: string, fly: boolean) {
    if (id && st.muni && !bodyOf(id)!.m.includes(st.muni)) setMuni("");
    st.body = id;
    st.river = "";
    if (id || st.kup || st.hid) { st.kup = ""; st.hid = ""; map.selectPoint(""); }
    st.range = "36";
    hoverRead = null;
    const b = id ? bodyOf(id) : undefined;
    if (b && !metricsFor(b).includes(st.metric)) st.metric = "ndci";
    if (b) ripple(...map.clientPoint(b.centre[0], b.centre[1]), 1.3);
    map.selectBody(id);
    map.selectRiver(b?.type === "river" ? b.river! : "", undefined);
    if (!b) map.setOfficial([]);
    refresh();
    if (id && fly) {
      map.flyToBody(id);
      if (innerWidth <= 1000) setTimeout(() => ($("#pb") as HTMLElement).scrollIntoView({ block: "start", behavior: "smooth" }), 600);
    }
  }
  function setRiver(name: string, fit = true) {
    if (!st.sat && name) {
      // without the satellite demo a river means its ZHMS gauge, if it has one
      const g = Object.entries(official.links?.stations ?? {}).find(([, s]) => s.water === name);
      if (g) setPoint("hid", g[0], true);
      return;
    }
    const mon = bodyOfRiver(name);
    if (mon) { setBody(mon.id, true); return; }
    st.river = name;
    st.body = "";
    map.selectBody("");
    map.selectRiver(name, fit && name ? index.rivers.find((r) => r.n === name)?.bb : undefined);
    refresh();
  }
  function setTab(t: Tab) { st.tab = t; drawDetail(); }

  // ---------------------------------------------------------------- wiring
  $("#kinds").addEventListener("click", (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>("[data-mode]"); if (b) setMode(b.dataset.mode as Mode); });
  $("#sat-on").addEventListener("change", (e) => setSat((e.target as HTMLInputElement).checked));
  $("#near").addEventListener("click", () => void locate());
  $("#flood-on").addEventListener("change", (e) => {
    const on = (e.target as HTMLInputElement).checked;
    map.setVisible("flood", on);
    $("#flood-note").hidden = !on;
    // the ministry file covers only the Skadar lake, Zeta and Moraca area, so show it
    if (on) map.map.fitBounds([[19.01, 41.85], [19.58, 42.37]], { padding: 40, duration: matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 900 });
  });
  $("#metrics").addEventListener("click", (e) => { const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-metric]"); if (b && !b.disabled) setMetric(b.dataset.metric as Metric); });
  $("#tabs").addEventListener("click", (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>("[data-tab]"); if (b) setTab(b.dataset.tab as Tab); });
  // arrow keys inside the tab list and the two option groups (ARIA tabs and radio pattern); the groups are redrawn on change, so the
  // new button is looked up again by its data attribute
  const arrows = (root: HTMLElement, attr: "tab" | "mode" | "metric") => root.addEventListener("keydown", (e) => {
    const k = e.key;
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(k)) return;
    const items = [...root.querySelectorAll<HTMLButtonElement>(`[data-${attr}]`)].filter((b) => !b.disabled);
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    e.preventDefault();
    const j = k === "Home" ? 0 : k === "End" ? items.length - 1 : (i + (k === "ArrowLeft" || k === "ArrowUp" ? -1 : 1) + items.length) % items.length;
    const v = items[j].dataset[attr]!;
    items[j].click();
    root.querySelector<HTMLElement>(`[data-${attr}="${v}"]`)?.focus();
  });
  arrows($("#tabs"), "tab");
  arrows($("#kinds"), "mode");
  arrows($("#metrics"), "metric");
  slider.addEventListener("input", () => setMonth(months[Number(slider.value)]));
  $("#m-prev").addEventListener("click", () => setMonth(months[Math.max(0, months.indexOf(st.month) - 1)]));
  $("#m-next").addEventListener("click", () => setMonth(months[Math.min(months.length - 1, months.indexOf(st.month) + 1)]));
  $("#m-last").addEventListener("click", () => setMonth(last));
  $<HTMLSelectElement>("#sel-muni").addEventListener("change", (e) => setMuni((e.target as HTMLSelectElement).value));
  $("#layers").addEventListener("change", (e) => { const t = e.target as HTMLInputElement; if (t.dataset.layer) map.setVisible(t.dataset.layer as LayerKey, t.checked); });
  $("#z-in").addEventListener("click", () => map.zoomBy(1));
  $("#z-out").addEventListener("click", () => map.zoomBy(-1));
  $("#z-all").addEventListener("click", () => { setMuni(""); setBody("", false); setRiver("", false); map.clearPin(); });
  $("#sat").setAttribute("aria-pressed", String(SATELLITE_FIRST));
  drawAttr();
  $("#sat").addEventListener("click", (e) => {
    const on = !map.satellite;
    map.setSatellite(on);
    (e.currentTarget as HTMLElement).setAttribute("aria-pressed", String(on));
    drawAttr();
  });
  const q = $<HTMLInputElement>("#q");
  let qTimer = 0;
  q.addEventListener("input", () => { clearTimeout(qTimer); qTimer = window.setTimeout(() => { st.q = q.value; osmShown = 80; placeRes = null; drawTiles(); if (st.tab === "spisak") drawListInner(); if (st.tab === "stanje" && !st.body && !st.river && !st.kup && !st.hid) drawDetail(); }, 140); });
  const searchPlaces = async () => {
    const text = q.value.trim();
    if (text.length < 3) return;
    placeRes = { q: text, res: "loading" };
    st.tab = "spisak";
    refresh({ detail: true });
    const res = await searchPlace(text);
    if (placeRes && placeRes.q === text) { placeRes = { q: text, res }; drawList(); }
  };
  $("#q-place").addEventListener("click", () => void searchPlaces());
  q.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); void searchPlaces(); } });

  $("#tiles").addEventListener("click", (e) => { const t = (e.target as HTMLElement).closest<HTMLElement>("[data-body]"); if (t) setBody(t.dataset.body!, true); });
  $("#detail").addEventListener("click", async (e) => {
    const t = e.target as HTMLElement;
    const row = t.closest<HTMLElement>("[data-pt],[data-body],[data-river],[data-place],[data-live]");
    if (t.closest("#more-osm")) { osmShown += 120; drawList(); return; }
    if (t.closest("#load-live") && st.muni) {
      const slug = st.muni;
      const f = boundaries.features.find((x) => x.properties.slug === slug)!;
      live = { muni: slug, res: "loading" };
      drawList();
      const res = await namedWater(bboxOf(f));
      if (live && live.muni === slug) { live = { muni: slug, res }; drawList(); }
      return;
    }
    if (!row) return;
    if (row.dataset.pt) { const [k, ...id] = row.dataset.pt.split(":"); setPoint(k as Mode, id.join(":"), true); }
    else if (row.dataset.body) setBody(row.dataset.body, true);
    else if (row.dataset.river) setRiver(row.dataset.river);
    else if (row.dataset.place && placeRes && placeRes.res !== "loading" && placeRes.res.ok) { const p = placeRes.res.data[Number(row.dataset.place)]; map.flyToPoint(p.lon, p.lat, p.name); }
    else if (row.dataset.live && live && live.res !== "loading" && live.res.ok) {
      const have = new Set(bodies.map((b) => b.label.toLowerCase()));
      const w = live.res.data.filter((x) => !have.has(x.name.toLowerCase()))[Number(row.dataset.live)];
      if (w) map.flyToPoint(w.lon, w.lat, w.name, 14);
    }
  });

  $("#detail").addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    if (t.closest("[data-act=close]")) { setBody("", false); setRiver("", false); return; }
    const beach = t.closest<HTMLElement>("[data-beach]");
    if (beach) {
      const open = beach.getAttribute("aria-expanded") !== "true";
      beach.setAttribute("aria-expanded", String(open));
      const d = document.getElementById(`bd-${beach.dataset.beach}`);
      if (d) { d.hidden = !open; if (open) void official.fillBeach(d, Number(beach.dataset.beach)); }
      return;
    }
    if (t.closest("#range-toggle")) { st.range = st.range === "36" ? "all" : "36"; drawDetail(); return; }
    const del = t.closest<HTMLElement>("[data-del]");
    if (del) { observations = observations.filter((o) => o.id !== del.dataset.del); saveObservations(observations); drawDetail(); return; }
    if (t.closest("#o-copy")) {
      const text = exportText(observations);
      const done = () => { const m = document.getElementById("o-copy"); if (m) m.textContent = "Kopirano"; };
      if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, () => window.prompt("Kopirajte tekst:", text));
      else window.prompt("Kopirajte tekst:", text);
    }
  });
  $("#detail").addEventListener("submit", (e) => {
    e.preventDefault();
    const bodyId = ($("#o-body") as unknown as HTMLSelectElement).value;
    const res = makeObservation({
      body: bodyId, bodyLabel: bodyOf(bodyId)?.label ?? "", month: ($("#o-month") as unknown as HTMLInputElement).value,
      category: ($("#o-cat") as unknown as HTMLSelectElement).value as CategoryId, text: ($("#o-text") as unknown as HTMLTextAreaElement).value,
    });
    if ("error" in res) { formMsg = { text: res.error, bad: true }; $("#o-msg").textContent = res.error; $("#o-msg").classList.add("bad"); return; }
    observations = [res, ...observations];
    const stored = saveObservations(observations);
    formMsg = { text: stored ? "Sačuvano u ovom pregledaču. Kopirajte tekst ispod da ga pošaljete." : "Pregledač ne dozvoljava čuvanje (privatni prozor?). Kopirajte tekst da ga ne izgubite.", bad: !stored };
    drawDetail();
  });

  await map.ready;
  for (const l of LAYERS) map.setVisible(l.key, l.on);
  map.setBodyColours(colours());
  const measure = () => {
    const stage = $("#stage");
    const lw = ($(".pa") as HTMLElement).getBoundingClientRect().width;
    void stage;
    const narrow = innerWidth <= 1000;
    map.pad = narrow ? { left: 20, right: 20, top: 32, bottom: 32 } : { left: Math.min(260, lw * 0.6), right: 28, top: 40, bottom: 40 };
  };
  measure();
  addEventListener("resize", measure);
  refresh();
  status.hidden = true;
  shell.watch(document);
  // test hook for screenshots: ?muni=budva&body=m_budva&metric=ndci&month=2026-08&tab=javi&kind=sea&sat=1
  const qp = new URLSearchParams(location.search);
  if (qp.get("demo") === "1") setSat(true);
  void official.questionPoints().then((all) => {
    pts = new Map(all.map((p) => [`${p.kind}:${p.id}`, p]));
    map.setPoints(all);
    const kp = qp.get("kup"), hp = qp.get("hid");
    if (kp && pts.has(`kup:${kp}`)) setPoint("kup", kp, true);
    else if (hp && pts.has(`hid:${hp}`)) setPoint("hid", hp, true);
    else if (qp.get("mode") === "hid") setMode("hid");
    else void pickStart();
  });
  if (qp.get("kind") && KINDS.some((k) => k.id === qp.get("kind"))) setKind(qp.get("kind") as Kind);
  if (qp.get("muni")) setMuni(qp.get("muni")!);
  if (qp.get("metric") && ["ndci", "red", "ext"].includes(qp.get("metric")!)) setMetric(qp.get("metric") as Metric);
  if (qp.get("month")) setMonth(qp.get("month")!);
  if (qp.get("river")) setRiver(qp.get("river")!);
  if (qp.get("tab") && TABS.some((t) => t.id === qp.get("tab"))) st.tab = qp.get("tab") as Tab;
  if (qp.get("body") && bodyOf(qp.get("body")!)) setBody(qp.get("body")!, true);
  else if (qp.get("tab")) drawDetail();
  if (qp.has("sat") && (qp.get("sat") === "1") !== map.satellite) $("#sat").click();
  qp.get("layers")?.split(",").forEach((k) => {
    const box = document.querySelector<HTMLInputElement>(`[data-layer="${k}"]`);
    if (box) { box.checked = true; map.setVisible(k as LayerKey, true); }
  });
  return { map, state: st };
}
