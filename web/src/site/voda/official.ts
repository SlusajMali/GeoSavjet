// Official (non-satellite) evidence on the Voda page, in three separate, labelled blocks per water body:
//   Laboratorija  stvarni podaci: Morsko dobro / IBM Kotor bathing classes (sea), ZHMS yearly lab report (rivers, lakes, coast)
//   Uživo         stvarni podaci, nekontrolisani: ZHMS hydrological stations; procjena (model): Open-Meteo sea temperature
//   Satelit       procjena: the existing Sentinel-2 story (drawn by tool.ts)
// The blocks are never merged into one score. Classes are quoted verbatim with their source; the words "bezbjedno" / "opasno"
// are never used. Live sources go through our Pages Functions (/kupalista, /hidro); when they fail, the page uses the static
// snapshots in public/data/water and says how old they are.
import {
  BATHING_CLASS, beachHistory, beachSummary, classWord, dmy, fmtLab, hydroSummary, labSitesFor, LAB_ORDER, localNowMs, newSince, seasonState, tally, zhmsTime,
  type BathingDetailFile, type BathingFile, type HydroSeries, type HydroSnapshot, type LabFile, type LabSite, type Links, type Pt, type Round, type RoundResult, type Sample,
} from "../../analysis/waterlive";
import { bacteriaHtml } from "./bacteria";
import { waterSrc } from "./data";
import { plural } from "./model";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const comma = (n: number, d = 1) => n.toFixed(d).replace(".", ",");
const chip = (t: string, cls = "real") => `<span class="chip sm ${cls}">${t}</span>`;
const todayIso = () => new Date().toISOString().slice(0, 10);
const okLonLat = (p: unknown): p is [number, number] => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]);
const fin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
/** class name of a bathing result; an unknown code is shown as such, never guessed */
const clsName = (c: number | undefined) => (c !== undefined && BATHING_CLASS[c]) || "nepoznata ocjena";
const clsColour = (c: number | undefined) => (c !== undefined && BATH_COLOUR[c]) || "transparent";
/** a published lab number; NaN or Infinity in a file reads as not published */
const labNum = (v: Parameters<typeof fmtLab>[0]) => (typeof v === "number" && !Number.isFinite(v) ? "nije objavljeno" : fmtLab(v));
/** "16.12.2025" in the report text -> "16. 12. 2025." like every other date on the page */
const dotDate = (t: string) => t.replace(/\b(\d{1,2})\.(\d{1,2})\.(\d{4})\b\.?/g, (_m, d, m, y) => `${+d}. ${+m}. ${y}.`);
/** "zadnjeg dana", "zadnja 3 dana", "zadnjih 7 dana" (the old text read "zadnjih 1 dana") */
const lastDays = (n: number) => (n <= 1 ? "zadnjeg dana" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? `zadnja ${n} dana` : `zadnjih ${n} dana`);
/** how old a snapshot is, said only when it is older than two days, so an old file is never read as today's */
const ageNote = (iso: string) => {
  const d = Math.floor((Date.now() - Date.parse(iso)) / 86_400_000);
  return Number.isFinite(d) && d > 2 ? ` (prije ${plural(d, "dan", "dana", "dana")})` : "";
};
/** newest season with at least one published round, or null */
function newestRound(b: BathingFile): { y: number; rb: number; res: Record<string, RoundResult> } | null {
  const ys = Object.keys(b.years ?? {}).map(Number).filter((y) => Number.isFinite(y) && Object.keys(b.years[String(y)]?.r ?? {}).length).sort((p, q) => p - q);
  if (!ys.length) return null;
  const y = ys[ys.length - 1];
  const r = b.years[String(y)].r;
  const rb = Math.max(...Object.keys(r).map(Number).filter(Number.isFinite));
  return Number.isFinite(rb) ? { y, rb, res: r[String(rb)] ?? {} } : null;
}

/** Ordinal ramp of the four bathing classes, one hue light to dark (validated with the dataviz checker against the panel). Text label always beside. */
export const BATH_COLOUR: Record<number, string> = { 0: "transparent", 1: "#C4E6FA", 2: "#74BDEE", 3: "#3489D6", 4: "#1F5FB0" };

const PARAM_KEY_FIRST = ["o2", "bod5", "ph", "turb", "no3", "nh4", "opo4", "tpo4"];

async function getJson<T>(url: string, timeoutMs = 8000, acceptErrors = false): Promise<T | null> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { signal: ctl.signal });
    if (!r.ok && !acceptErrors) return null;
    const ct = r.headers.get("content-type") ?? "";
    if (!ct.includes("json")) return null; // dev server answers index.html for unknown paths
    return (await r.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

type ProxyAnswer<T> = { ok: true; fetched: string; data: T } | { ok: false; why: string };

export interface Origin { live: boolean; when: string }
export interface OfficialPoint { kind: "lab" | "hidro" | "kup"; lonlat: [number, number]; tip: string; cls?: number }
/** A point of the two questions: a beach (id = Morsko dobro id) or a ZHMS gauge (id = station code). c = fill colour. */
export interface QPoint { kind: "kup" | "hid"; id: string; lonlat: [number, number]; tip: string; c: string }

export class Official {
  lab: LabFile | null = null;
  links: Links | null = null;
  private bathing: BathingFile | null = null;
  private bathingLoad: Promise<BathingFile | null> | null = null;
  private bathingOrigin: Origin | null = null;
  private detail = new Map<string, { rows: Sample[]; origin: Origin }>();
  private detailFile: Promise<BathingDetailFile | null> | null = null;
  private snapshot: Promise<HydroSnapshot | null> | null = null;
  private liveEmpty = new Set<string>();
  private series = new Map<string, Promise<{ s: HydroSeries; origin: Origin } | null>>();
  /** set after the first failed proxy call, so the rest of the visit goes straight to the snapshots */
  private proxyDown = { kup: false, hid: false };

  static async load(): Promise<Official> {
    const o = new Official();
    const [lab, links] = await Promise.all([getJson<LabFile>(waterSrc("lab_2025.json")), getJson<Links>(waterSrc("links.json"))]);
    o.lab = lab;
    o.links = links;
    return o;
  }

  linksOf(bodyId: string) { return this.links?.bodies[bodyId] ?? null; }

  // ------------------------------------------------------------ bathing (Morsko dobro)
  loadBathing(): Promise<BathingFile | null> {
    if (this.bathingLoad) return this.bathingLoad;
    this.bathingLoad = (async () => {
      const file = await getJson<BathingFile>(waterSrc("bathing.json"));
      if (!file) return null;
      this.bathing = file;
      this.bathingOrigin = { live: false, when: file.generated };
      // live: ask the proxy for this season's calendar; fetch the newest round only if it is newer than the snapshot
      const y = new Date().getFullYear();
      const cal = this.proxyDown.kup ? null : await getJson<ProxyAnswer<Round[]>>(`/kupalista/calendar?godina=${y}`);
      if (!cal || !cal.ok) { this.proxyDown.kup = true; return file; }
      const rounds = cal.data;
      const have = file.years[String(y)];
      const lastLive = rounds[rounds.length - 1];
      const haveRb = have ? Math.max(0, ...Object.keys(have.r).map(Number)) : 0;
      if (lastLive && lastLive.rb > haveRb) {
        const r = await getJson<ProxyAnswer<{ results: Record<string, RoundResult> }>>(`/kupalista/round?godina=${y}&rb=${lastLive.rb}`);
        if (r && r.ok) {
          const yr = file.years[String(y)] ?? (file.years[String(y)] = { rounds: [], season: {}, r: {} });
          yr.r[String(lastLive.rb)] = r.data.results;
        }
      }
      if (rounds.length) file.years[String(y)] = { ...(file.years[String(y)] ?? { season: {}, r: {} }), rounds };
      this.bathingOrigin = { live: true, when: cal.fetched };
      return file;
    })();
    return this.bathingLoad;
  }

  /** samples of one beach in the newest season: live through the proxy, else the snapshot file */
  async beachSamples(id: number, year: number): Promise<{ rows: Sample[]; origin: Origin } | null> {
    const key = `${year}:${id}`;
    const hit = this.detail.get(key);
    if (hit) return hit;
    if (!this.proxyDown.kup) {
      const r = await getJson<ProxyAnswer<Sample[]>>(`/kupalista/beach?godina=${year}&id=${id}`);
      if (r && r.ok) { const v = { rows: r.data, origin: { live: true, when: r.fetched } }; this.detail.set(key, v); return v; }
      this.proxyDown.kup = true;
    }
    this.detailFile ??= getJson<BathingDetailFile>(waterSrc(`bathing_detail_${this.bathing?.detailYear ?? year}.json`));
    const f = await this.detailFile;
    if (!f || f.year !== year) return null;
    const v = { rows: f.detail[String(id)] ?? [], origin: { live: false, when: f.generated } };
    this.detail.set(key, v);
    return v;
  }

  // ------------------------------------------------------------ hydro (ZHMS live stations)
  stationSeries(code: string): Promise<{ s: HydroSeries; origin: Origin } | null> {
    const hit = this.series.get(code);
    if (hit) return hit;
    const p = (async () => {
      if (!this.proxyDown.hid) {
        const r = await getJson<ProxyAnswer<HydroSeries>>(`/hidro/series?s=${encodeURIComponent(code)}`, 8000, true);
        if (r && r.ok) return { s: r.data, origin: { live: true, when: r.fetched } };
        // the proxy works but ZHMS has no readings for this one station: not a reason to stop asking for the others
        if (r && !r.ok && (r as { why?: string }).why === "nema očitavanja") this.liveEmpty.add(code);
        else this.proxyDown.hid = true;
      }
      this.snapshot ??= getJson<HydroSnapshot>(waterSrc("hydro_live.json"));
      const snap = await this.snapshot;
      const s = snap?.stations[code];
      return s && !s.error && s.lastMs ? { s, origin: { live: false, when: snap!.generated } } : null;
    })();
    this.series.set(code, p);
    return p;
  }

  /** Map points of one body: ZHMS lab sites, ZHMS live stations and (once loaded) the beaches coloured by their latest class. */
  points(bodyId: string): OfficialPoint[] {
    const l = this.linksOf(bodyId);
    if (!l) return [];
    const out: OfficialPoint[] = [];
    for (const s of labSitesFor(bodyId, this.links, this.lab)) if (okLonLat(s.lonlat)) out.push({ kind: "lab", lonlat: s.lonlat, tip: `ZHMS laboratorija: ${s.water}, ${s.name}` });
    for (const c of l.hydro ?? []) { const st = this.links!.stations[c]; if (st && okLonLat(st.lonlat)) out.push({ kind: "hidro", lonlat: st.lonlat, tip: `ZHMS stanica uživo: ${st.name}` }); }
    const b = this.bathing;
    const nr = l.bathing && b ? newestRound(b) : null;
    if (b && nr) {
      for (const x of b.beaches ?? []) if (x.muni === l.bathing && okLonLat(x.c)) {
        const r = nr.res[String(x.id)];
        out.push({ kind: "kup", lonlat: x.c, cls: r?.[2] ?? 0, tip: `${x.name}: ${r ? `${clsName(r[2])}, ${dmy(r[0])}` : "nije u posljednjem ispitivanju"} (Morsko dobro)` });
      }
    }
    return out;
  }

  // ------------------------------------------------------------ the two questions (beach class, gauge level)
  /** Every beach (newest official class as colour) and every ZHMS gauge, for the map. */
  async questionPoints(): Promise<QPoint[]> {
    const b = await this.loadBathing();
    const out: QPoint[] = [];
    const today = todayIso();
    for (const x of b?.beaches ?? []) {
      if (!okLonLat(x.c)) continue;
      const l = beachSummary(b!, x.id, today).latest;
      out.push({ kind: "kup", id: String(x.id), lonlat: x.c, c: l ? BATH_COLOUR[l.cls] ?? "rgba(0,0,0,0)" : "rgba(0,0,0,0)", tip: `${x.name || "kupalište"}: ${l ? `${clsName(l.cls)}, ${dmy(l.date)}` : "nema objavljenog rezultata"} (Morsko dobro)` });
    }
    for (const [code, st] of Object.entries(this.links?.stations ?? {})) if (okLonLat(st.lonlat)) out.push({ kind: "hid", id: code, lonlat: st.lonlat, c: "", tip: `${st.name}, ${st.water} (ZHMS vodomjerna stanica)` });
    return out;
  }

  /** Newest sampling round of the whole coast and the state of the season (start screen of question 1). */
  async bathingOverview(): Promise<string> {
    const b = await this.loadBathing();
    if (!b) return `<p class="ev-none">Rezultati ispitivanja kupališta se nisu učitali (Morsko dobro). Pokušajte kasnije.</p>`;
    const nr = newestRound(b);
    if (!nr) return `<p class="ev-none">Morsko dobro još nije objavilo nijedno ispitivanje u podacima koje imamo.</p>`;
    const yr = b.years[String(nr.y)];
    const round = (yr.rounds ?? []).find((r) => r.rb === nr.rb);
    const t = tally(nr.res);
    const counts = [1, 2, 3, 4].filter((c) => t[c]).map((c) => `${clsName(c)}: ${t[c]}`).join(", ");
    const st = seasonState(yr.rounds ?? [], nr.y, todayIso());
    const season = st.ended ? `Sezona uzorkovanja ${nr.y}. je završena, sljedeća obično počinje krajem maja ili početkom juna. Prikazani su posljednji rezultati.` : "Sezona uzorkovanja traje, Morsko dobro uzorkuje otprilike svakih 15 dana.";
    return `<p class="ov">Posljednje ispitivanje, ${nr.rb}. u ${nr.y}.${round ? ` (${dmy(round.from)} do ${dmy(round.to)})` : ""}: ${counts || "nema rezultata"}.</p><p class="season">${season}</p>`;
  }

  /** Card of one beach: newest official class, sampling date, season history. Nothing beyond what Morsko dobro published. */
  async beachCard(id: number): Promise<string> {
    const b = await this.loadBathing();
    if (!b) return `<p class="ev-none">Rezultati ispitivanja kupališta se nisu učitali (Morsko dobro). Pokušajte kasnije.</p>`;
    const x = b.beaches.find((v) => v.id === id);
    if (!x) return `<p class="ev-none">Ovo kupalište nije u našim podacima.</p>`;
    const today = todayIso();
    const s = beachSummary(b, id, today);
    const nr = newestRound(b);
    const st = nr ? seasonState(b.years[String(nr.y)].rounds ?? [], nr.y, today) : null;
    let head = `<p class="stat">Za ovo kupalište Morsko dobro nije objavilo nijedan rezultat u podacima koje imamo (od 2020. godine).</p>`;
    let note = "";
    if (s.latest) {
      head = `<p class="stat"><i class="bd" style="background:${clsColour(s.latest.cls)}"></i><b>${esc(clsName(s.latest.cls))}</b>, uzorkovano ${dmy(s.latest.date)}${s.ageDays !== null ? `, prije ${plural(s.ageDays, "dan", "dana", "dana")}` : ""}.</p>`;
      if (st?.ended) note = `Sezona ispitivanja ${st.year}. je završena${st.last ? ` (posljednje ispitivanje ${dmy(st.last.to)})` : ""}; sljedeća obično počinje krajem maja ili početkom juna. Ovo je posljednji rezultat.`;
      else if (s.ageDays !== null && s.ageDays > 20) note = `Sezona traje, a posljednji rezultat ovog kupališta je star ${plural(s.ageDays, "dan", "dana", "dana")}; noviji još nije u podacima koje prikazujemo.`;
      else if (st?.nextEstimate) note = `Sljedeće ispitivanje se očekuje oko ${dmy(st.nextEstimate)} ${chip("procjena", "est")}.`;
    }
    const seasons = s.seasons.map((y) => `<li><b>${y.year}.</b> ${y.cls !== null ? `ocjena za sezonu: ${esc(clsName(y.cls))}` : "ocjena za sezonu nije objavljena"}, ${plural(y.results.length, "ispitivanje", "ispitivanja", "ispitivanja")} <span class="strip-d" aria-hidden="true">${y.results.map((r) => `<i class="bd" style="background:${clsColour(r.cls)}" title="${dmy(r.date)}: ${clsName(r.cls)}"></i>`).join("")}</span></li>`).join("");
    const o = this.bathingOrigin;
    return `<header class="bh"><div><h2 class="bt">${esc(x.name || "Kupalište bez imena")}</h2><p class="bm mono">kupalište · ${esc(x.muni)}</p></div><button type="button" class="mini" data-act="close">Zatvori</button></header>
      <section class="ev ev-lab" aria-label="Ocjena kupališta"><h3 class="ev-h">Službena ocjena ${chip("stvarni podaci")}</h3>
      ${head}${note ? `<p class="season">${note}</p>` : ""}
      <p class="fixed">Ocjena važi za to kupalište i taj dan uzorkovanja. Ne tvrdimo ništa osim službene ocjene.</p>
      <div class="sea-now" id="sea-now"><p class="ev-wait">Učitavamo stanje mora...</p></div>
      ${seasons ? `<h4>Zadnje sezone</h4><ul class="plainlist hist">${seasons}</ul>` : ""}
      ${s.latest ? `<button type="button" class="mini beach-b" data-beach="${id}" aria-expanded="false" aria-controls="bd-${id}">Detalji uzoraka</button><div class="beach-d" id="bd-${id}" hidden></div>` : ""}
      <p class="ev-src">Izvor: <a class="u" href="${esc(b.source?.url ?? "https://monitoring.morskodobro.me")}" target="_blank" rel="noopener">JP Morsko dobro</a> (laboratorija Instituta za biologiju mora Kotor), ocjena po Pravilniku o kvalitetu vode za kupanje (Sl. list CG 28/19), ${esc(b.source?.permission ?? "")}. ${o ? (o.live ? `Provjereno uživo ${dmy(o.when)}` : `Snimak podataka od ${dmy(o.when)}${ageNote(o.when)}; uživo provjera trenutno ne radi.`) : ""}</p></section>`;
  }

  /** Card of one ZHMS gauge: current level and temperature (filled by fillHydro). `labHtml` = optional yearly lab block, shown collapsed. */
  gaugeCard(code: string, labHtml = ""): string {
    const st = this.links?.stations[code];
    return `<header class="bh"><div><h2 class="bt">${esc(st?.name ?? code)}</h2><p class="bm mono">vodomjerna stanica · ${esc(st?.water ?? "")}</p></div><button type="button" class="mini" data-act="close">Zatvori</button></header>
      <section class="ev ev-live" aria-label="Vodostaj"><h3 class="ev-h">Vodostaj sada ${chip("operativni, nekontrolisani podaci ZHMS", "live")}</h3>
      <ul class="hydro"><li class="hst" data-st="${esc(code)}"><span class="hv">Učitavamo...</span></li></ul>
      <p class="ev-src">Izvor: <a class="u" href="https://www.meteo.co.me/page.php?id=79" target="_blank" rel="noopener">ZHMS, automatske hidrološke stanice</a>, uz saglasnost ZHMS. ZHMS kaže: „Podaci koji se prikazuju na sajtu, u realnom vremenu, nijesu prošli kontrolu i mogu sadržati pogrešne vrijednosti.“ Vodostaj je visina vode na vodomjeru u odnosu na njegovu nulu, nije dubina ni protok.</p></section>
      ${labHtml ? `<details class="more"><summary>Godišnja laboratorijska ocjena ZHMS, detalji</summary>${labHtml}</details>` : ""}`;
  }

  /** Body ids whose links list this gauge (for the collapsed lab block). */
  bodiesOfGauge(code: string): string[] {
    return Object.entries(this.links?.bodies ?? {}).filter(([, v]) => v.hydro?.includes(code)).map(([id]) => id);
  }

  // ------------------------------------------------------------ "new since your last visit"
  /** Stamps of what is newest now; compared with the visitor's last visit (localStorage, convenience only). */
  async visitNews(satMonth: string): Promise<string[]> {
    const b = await this.loadBathing();
    let bath = "";
    if (b) for (const yr of Object.values(b.years)) for (const res of Object.values(yr.r)) for (const r of Object.values(res)) if (r[0] > bath) bath = r[0];
    const now: Record<string, string> = { sat: satMonth, lab: String(this.lab?.year ?? ""), bath };
    let prev: Record<string, string> | null = null;
    try { const raw = localStorage.getItem("voda:seen"); prev = raw ? (JSON.parse(raw) as Record<string, string>) : null; } catch { prev = null; }
    try { localStorage.setItem("voda:seen", JSON.stringify(now)); } catch { /* private window: no memory, no hint */ }
    const words: Record<string, string> = {
      sat: `satelitski mjesec ${satMonth}`,
      lab: `ZHMS laboratorijski izvještaj za ${this.lab?.year}`,
      bath: bath ? `ispitivanje mora na kupalištima od ${dmy(bath)}` : "",
    };
    return newSince(prev, now).map((k) => words[k]).filter(Boolean);
  }

  // ------------------------------------------------------------ HTML: Laboratorija
  labBlock(bodyId: string, type: "lake" | "river" | "sea", label: string): string {
    const links = this.linksOf(bodyId);
    const sites = labSitesFor(bodyId, this.links, this.lab);
    const parts: string[] = [];
    if (type === "sea" && links?.bathing) parts.push(`<div class="bath" id="bath" data-muni="${esc(links.bathing)}"><p class="ev-wait">Učitavamo rezultate ispitivanja kupališta...</p></div>`);
    for (const s of sites) parts.push(this.siteHtml(s));
    if (sites.length) parts.push(this.labFooter());
    // without our lab or links file we cannot tell whether official measurements exist, so we say the file failed, not "none found"
    if ((!this.lab || !this.links) && sites.length === 0 && (!this.links || links?.lab.length)) parts.push(`<p class="ev-none">Laboratorijski podaci se nisu učitali. Osvježite stranicu ili pokušajte kasnije.</p>`);
    if (!parts.length) {
      parts.push(`<p class="ev-none">Za ${type === "river" ? "ovu rijeku" : type === "sea" ? "ovaj dio mora" : "ovo jezero"} nismo našli javna laboratorijska mjerenja; prikazujemo samo satelitsku procjenu.${type === "lake" ? " Ni za jedno slatkovodno kupalište u Crnoj Gori nismo našli javno bakteriološko praćenje." : ""}</p>`);
    }
    // bacteria counts (ZHMS): numbers where the report has them, the same plain sentence everywhere else; after the beaches
    const bact = bacteriaHtml(sites, this.lab);
    if (bact) parts.splice(type === "sea" && links?.bathing ? 1 : 0, 0, bact);
    return `<section class="ev ev-lab" aria-label="Laboratorija, ${esc(label)}"><h3 class="ev-h">Laboratorija ${chip("stvarni podaci")}</h3>${parts.join("")}</section>`;
  }

  private siteHtml(s: LabSite): string {
    const lab = this.lab!;
    const L = lab.legend;
    const ov = s.overall;
    const pot = s.class_kind === "potencijal";
    const dates = s.dates ? s.dates.split("-").map((d) => { const [dd, mm] = d.split("/").map(Number); return `${dd}. ${mm}.`; }).join(" do ") : "";
    const keys = [...LAB_ORDER].filter((k) => s.values[k] || s.classes[k]);
    const first = keys.filter((k) => PARAM_KEY_FIRST.includes(k));
    const rest = keys.filter((k) => !PARAM_KEY_FIRST.includes(k));
    const row = (k: string) => {
      const p = lab.params[k] ?? { label: k, unit: "" };
      const v = s.values[k];
      const cls = s.classes[k];
      const vals = !v ? `<td colspan="3" class="na">vrijednosti nisu u tabeli</td>` : v.range ? `<td colspan="3">${esc(v.range.replace(/(\d),(\d)/g, "$1,$2"))} (raspon)</td>` : `<td>${esc(labNum(v.min))}</td><td>${esc(labNum(v.mean))}</td><td>${esc(labNum(v.max))}</td>`;
      return `<tr><th scope="row">${esc(p.label)}${p.unit ? ` <i>${esc(p.unit)}</i>` : ""}</th>${vals}<td class="cls">${cls ? esc(classWord(cls, L)) : `<span class="na" title="U izvještaju ZHMS ovaj parametar za ovaj tip vode nema ocjenu.">nije ocijenjen</span>`}</td></tr>`;
    };
    const head = `<thead><tr><th scope="col">Parametar</th><th scope="col">najmanje</th><th scope="col">srednje</th><th scope="col">najviše</th><th scope="col">ocjena ZHMS</th></tr></thead>`;
    const ovLine = ov ? [
      ov.es ? `${pot ? "ekološki potencijal" : "ekološki status"} po opštim fizičko-hemijskim elementima: <b>${esc(classWord(ov.es, L))}</b> (${esc(ov.es)})` : "",
      ov.hs ? `hemijski status po prioritetnim supstancama: <b>${esc(classWord(ov.hs, L))}</b> (${esc(ov.hs)})` : "",
      ov.spec ? `specifične zagađujuće supstance: <b>${esc(classWord(ov.spec, L))}</b> (${esc(ov.spec)})` : "",
    ].filter(Boolean) : [];
    return `<article class="site">
      <h4>${esc(s.water)}, ${esc(s.name)}</h4>
      <p class="src">ZHMS, mjerno mjesto ${esc(s.vt ?? "")}${s.vt_type ? ` (tip ${esc(s.vt_type)})` : ""}, ${lab.sampling.count} uzorkovanja ${dates ? `od ${dates} ${lab.year}.` : `u ${lab.year}.`}</p>
      ${ovLine.length ? `<p class="ov">Ocjena ZHMS za ${lab.year}: ${ovLine.join("; ")}.</p>` : ""}
      ${ov && !ov.hs ? `<p class="na-line">Prioritetne supstance (metali, pesticidi) ovdje nisu mjerene ${lab.year}.</p>` : ""}
      <div class="tw"><table class="lt">${head}<tbody>${first.map(row).join("")}</tbody></table></div>
      ${rest.length ? `<details class="more"><summary>Svi parametri (${keys.length})</summary><div class="tw"><table class="lt">${head}<tbody>${rest.map(row).join("")}</tbody></table></div></details>` : ""}
    </article>`;
  }

  labFooter(): string {
    if (!this.lab) return "";
    const src = this.lab.source;
    const last = this.lab.sampling.series[this.lab.sampling.series.length - 1]?.split("-")[1] ?? "";
    return `<p class="ev-src">Izvor: <a class="u" href="${esc(src.url)}" target="_blank" rel="noopener">${esc(src.name)}</a>, objavljen ${dmy(src.published)}, ${esc(src.permission ?? "")}. ${esc(this.lab.sampling.text)} Ocjene su prepisane iz izvještaja po pravilniku: ${esc(src.rule)}. Posljednje uzorkovanje u izvještaju: ${esc(dotDate(last)) || "nije navedeno"}; ZHMS izvještaj izlazi jednom godišnje, oko aprila.</p>`;
  }

  /** Fill the bathing part of the Laboratorija block for one municipality (async: the bathing file is loaded lazily). */
  async fillBathing(host: HTMLElement, muni: string): Promise<void> {
    const b = await this.loadBathing();
    if (!host.isConnected) return;
    if (!b) { host.innerHTML = `<p class="ev-none">Rezultati ispitivanja kupališta se nisu učitali (Morsko dobro). Pokušajte kasnije.</p>`; return; }
    const beaches = b.beaches.filter((x) => x.muni === muni);
    if (!beaches.length) { host.innerHTML = `<p class="ev-none">Morsko dobro nema kupališta u opštini ${esc(muni)} u svom pregledu.</p>`; return; }
    const nr = newestRound(b);
    if (!nr) { host.innerHTML = `<p class="ev-none">Morsko dobro još nije objavilo nijedno ispitivanje kupališta u opštini ${esc(muni)} koje imamo u podacima.</p>`; return; }
    const { y, rb, res } = nr;
    const yr = b.years[String(y)];
    const round = (yr.rounds ?? []).find((r) => r.rb === rb);
    const ids = new Set(beaches.map((x) => String(x.id)));
    const t = tally(res, ids);
    const today = todayIso();
    const st = seasonState(yr.rounds ?? [], y, today);
    const counts = Object.keys(t).map(Number).sort((p, q) => (p || 9) - (q || 9)).filter((c) => t[c]).map((c) => `${clsName(c)}: ${t[c]}`).join(", ");
    const missing = beaches.length - Object.values(t).reduce((a, b) => a + b, 0);
    const season = st.ended
      ? `Sezona uzorkovanja mora ${y}. je završena${st.last ? ` (posljednje ispitivanje ${dmy(st.last.to)})` : ""}; sljedeća obično počinje krajem maja ili početkom juna. Prikazan je posljednji rezultat.`
      : st.nextEstimate && st.nextEstimate < today ? `Sezona traje. Sljedeće ispitivanje je trebalo biti oko ${dmy(st.nextEstimate)} ${chip("procjena", "est")}, a njegov rezultat još nije u podacima koje prikazujemo.`
      : st.nextEstimate ? `Sezona traje. Sljedeće ispitivanje se očekuje oko ${dmy(st.nextEstimate)} ${chip("procjena", "est")} (Morsko dobro uzorkuje otprilike svakih 15 dana).` : "";
    const origin = this.bathingOrigin;
    const rows = beaches
      .map((x) => ({ x, r: res[String(x.id)] }))
      .sort((p, q) => (q.r?.[2] ?? -1) - (p.r?.[2] ?? -1) || String(p.x.name).localeCompare(String(q.x.name), "bs"))
      .map(({ x, r }) => {
        const hist = beachHistory(b, x.id).filter((h) => h.year >= y - 2);
        const strip = hist.map((h) => `<i class="bd" style="background:${clsColour(h.cls)}" title="${dmy(h.date)}: ${clsName(h.cls)}"></i>`).join("");
        return `<li><button type="button" class="beach" data-beach="${x.id}" aria-expanded="false">
          <span class="bs" style="background:${r ? clsColour(r[2]) : "transparent"}"></span>
          <b>${esc(x.name || "kupalište bez imena")}</b><span class="bc">${r ? `${esc(clsName(r[2]))}, ${dmy(r[0])}` : "nije u ovom ispitivanju"}</span>
          <span class="strip-d" aria-hidden="true">${strip}</span></button><div class="beach-d" id="bd-${x.id}" hidden></div></li>`;
      });
    // long lists (Budva 34, Herceg Novi 22) would push Uživo and Satelit far down: the first 8 (worst class first) stay open
    const SHOW = 8;
    const list = rows.length > SHOW + 2
      ? `<ul class="beaches">${rows.slice(0, SHOW).join("")}</ul><details class="more"><summary>Ostala kupališta (${rows.length - SHOW})</summary><ul class="beaches">${rows.slice(SHOW).join("")}</ul></details>`
      : `<ul class="beaches">${rows.join("")}</ul>`;
    host.innerHTML = `
      <h4>Kupališta, ${esc(muni)} <span class="mono sm">Morsko dobro / IBM Kotor</span></h4>
      <p class="ov">${rb}. ispitivanje ${y}.${round ? ` (${dmy(round.from)} do ${dmy(round.to)})` : ""}, ${beaches.length} kupališta u opštini. ${counts ? `${counts}${missing > 0 ? `, nije u ovom ispitivanju: ${missing}` : ""}.` : "Nema rezultata."}</p>
      ${season ? `<p class="season">${season}</p>` : ""}
      <p class="fixed">Ocjena važi za to kupalište i taj dan uzorkovanja.</p>
      <p class="legend-b">${[1, 2, 3, 4].map((c) => `<span><i class="bd" style="background:${BATH_COLOUR[c]}"></i>${BATHING_CLASS[c]}</span>`).join("")}<span><i class="bd none"></i>nije uzorkovano</span> · tačke: sva ispitivanja od ${y - 2}.</p>
      ${list}
      <p class="ev-src">Ocjena se daje po broju bakterija E. coli i crijevnih enterokoka u 100 ml (laboratorija Instituta za biologiju mora Kotor), po Pravilniku o kvalitetu vode za kupanje (Sl. list CG 28/19), usklađenom s Direktivom 2006/7/EZ. Granice za more u Direktivi: odlična do 250 E. coli i 100 enterokoka (95. percentil), dobra do 500 i 200 (95. percentil), zadovoljavajuća do 500 i 185 (90. percentil). Morsko dobro ne objavljuje same brojeve bakterija za kupališta, pa ih za kupališta ne prikazujemo. Izvor: <a class="u" href="${esc(b.source?.url ?? "https://monitoring.morskodobro.me")}" target="_blank" rel="noopener">monitoring.morskodobro.me</a>, ${esc(b.source?.permission ?? "")}. ${origin ? (origin.live ? `Provjereno uživo ${dmy(origin.when)}` : `Snimak podataka od ${dmy(origin.when)}${ageNote(origin.when)}; uživo provjera trenutno ne radi.`) : ""}</p>`;
  }

  /** Open one beach: every sample of the newest season with the field notes (sea temperature, salinity ...). */
  async fillBeach(host: HTMLElement, id: number): Promise<void> {
    const b = this.bathing;
    if (!b) return;
    host.innerHTML = `<p class="ev-wait">Učitavamo uzorke...</p>`;
    const y = b.detailYear;
    const d = await this.beachSamples(id, y);
    if (!host.isConnected) return;
    const hist = beachHistory(b, id);
    const seasons = [...new Set(hist.map((h) => h.year))].sort();
    const seasonCls = seasons.map((yy) => { const c = b.years[String(yy)]?.season?.[String(id)]; return c !== undefined ? `${yy}: ${clsName(c)}` : ""; }).filter(Boolean);
    const rows = (d?.rows ?? []).map((s) => `<tr><td>${dmy(s.date)} ${esc(s.time ?? "")}</td><td><i class="bd" style="background:${clsColour(s.cls)}"></i>${esc(clsName(s.cls))}${s.resampled?.length ? ` (ponovljeno ${s.resampled.map((r) => `${dmy(r.date)}: ${clsName(r.cls)}`).join(", ")})` : ""}</td><td>${fin(s.sea) ? comma(s.sea) : "-"}</td><td>${fin(s.sal) ? comma(s.sal) : "-"}</td><td>${esc([s.weather, s.waves, s.rainDay && s.rainDay !== "Bez kiše" ? `kiša: ${s.rainDay}` : "", s.comment].filter(Boolean).join(", ")) || "-"}</td></tr>`).join("");
    host.innerHTML = `${rows ? `<div class="tw"><table class="lt bt-t"><thead><tr><th scope="col">Uzorak ${y}.</th><th scope="col">Ocjena</th><th scope="col">More °C</th><th scope="col">Salinitet ‰</th><th scope="col">Bilješke s terena</th></tr></thead><tbody>${rows}</tbody></table></div>` : `<p class="ev-none">Za ${y}. nema pojedinačnih uzoraka ovog kupališta.</p>`}
      ${seasonCls.length ? `<p class="src">Ocjena za cijelu sezonu (Morsko dobro): ${esc(seasonCls.join(", "))}.</p>` : ""}
      ${d ? `<p class="src">${d.origin.live ? `Uživo preko našeg posrednika, ${dmy(d.origin.when)}` : `Iz snimka od ${dmy(d.origin.when)}${ageNote(d.origin.when)}`} Temperaturu i salinitet mjeri Morsko dobro pri uzorkovanju.</p>` : ""}`;
  }

  // ------------------------------------------------------------ HTML: Uživo
  liveBlock(bodyId: string, type: "lake" | "river" | "sea"): string {
    const links = this.linksOf(bodyId);
    const codes = links?.hydro ?? [];
    const parts: string[] = [];
    if (codes.length) {
      parts.push(`<p class="sub-h">ZHMS hidrološke stanice ${chip("stvarni podaci, nekontrolisani", "live")}</p>`);
      parts.push(`<ul class="hydro">${codes.map((c) => `<li class="hst" data-st="${esc(c)}"><b>${esc(this.links!.stations[c]?.name ?? c)}</b><span class="hv">Učitavamo...</span></li>`).join("")}</ul>`);
      parts.push(`<p class="ev-src">Izvor: <a class="u" href="https://www.meteo.co.me/page.php?id=79" target="_blank" rel="noopener">ZHMS, automatske hidrološke stanice</a>, uz saglasnost ZHMS. ZHMS kaže: „Podaci koji se prikazuju na sajtu, u realnom vremenu, nijesu prošli kontrolu i mogu sadržati pogrešne vrijednosti.“ Vodostaj je visina vode na vodomjeru u odnosu na njegovu nulu, nije dubina vode. Stanica mjeri samo vodostaj i temperaturu, ne kvalitet vode.</p>`);
    }
    if (type === "sea") parts.push(`<div id="live-sea"><p class="ev-wait">Učitavamo temperaturu mora...</p></div>`);
    if (!parts.length) parts.push(this.links ? `<p class="ev-none">Za ovu vodu nemamo izvor podataka uživo: na njoj nema automatske stanice ZHMS.</p>` : `<p class="ev-none">Spisak stanica se nije učitao, pa podatke uživo trenutno ne možemo prikazati.</p>`);
    return `<section class="ev ev-live" aria-label="Uživo"><h3 class="ev-h">Uživo</h3>${parts.join("")}</section>`;
  }

  async fillHydro(root: HTMLElement): Promise<void> {
    const items = [...root.querySelectorAll<HTMLElement>(".hst")];
    await Promise.all(items.map(async (li) => {
      const out = li.querySelector<HTMLElement>(".hv");
      try { await this.fillStation(li); } catch { if (out && li.isConnected) out.innerHTML = `<span class="na">Očitavanje ove stanice nismo mogli pročitati.</span>`; }
    }));
  }

  private async fillStation(li: HTMLElement): Promise<void> {
    {
      const code = li.dataset.st!;
      const r = await this.stationSeries(code);
      const out = li.querySelector<HTMLElement>(".hv");
      if (!out || !li.isConnected) return;
      const okPt = (p: Pt | null | undefined): p is Pt => Array.isArray(p) && fin(p[0]) && fin(p[1]);
      const V = (r?.s.V ?? []).filter(okPt), Tv = (r?.s.Tv ?? []).filter(okPt);
      const nowV = okPt(r?.s.nowV) ? r!.s.nowV : null;
      const nowL = localNowMs();
      const lv = r ? hydroSummary(V, nowV, nowL) : null;
      const tv = okPt(r?.s.nowTv) ? r!.s.nowTv : Tv.length ? Tv[Tv.length - 1] : null;
      if (!r || (!lv && !tv)) {
        out.innerHTML = `<span class="na">${!r && !this.liveEmpty.has(code) ? "Uživo provjera trenutno ne radi, a u našem snimku ova stanica nema očitavanja." : "ZHMS za ovu stanicu trenutno nema očitavanja."}</span>`;
        return;
      }
      const readMs = (lv?.now ?? tv!)[0];
      // a station is late when its newest reading is old at the moment we fetched it (live: now; snapshot: when the snapshot was made)
      const ref = r.origin.live ? nowL : localNowMs(new Date(r.origin.when));
      const age = (ref - readMs) / 3_600_000;
      const ageTxt = age > 48 ? `${Math.round(age / 24)} dana` : `${Math.max(0, Math.round(age))} h`;
      const vsTxt = lv ? (lv.vs === "iznad" ? `više od svih očitavanja ${lastDays(lv.days)}` : lv.vs === "ispod" ? `niže od svih očitavanja ${lastDays(lv.days)}` : `unutar raspona ${lastDays(lv.days)} (${Math.round(lv.min)} do ${Math.round(lv.max)} cm)`) : "";
      out.innerHTML = `${!r.origin.live ? `<b class="warn">Nije uživo: prikazan je naš snimak od ${dmy(r.origin.when)}${ageNote(r.origin.when)}.</b> ` : age > 6 ? `<b class="warn">Zadnje očitavanje je staro ${ageTxt}, stanica možda kasni ili ne radi.</b> ` : ""}${lv ? `vodostaj <b>${Math.round(lv.now[1])} cm</b>, ${vsTxt}` : `<span class="na">vodostaj nije dostupan</span>`}${tv ? `; temperatura vode <b>${comma(tv[1])} °C</b>` : "; ova stanica ne mjeri temperaturu vode"}
        <span class="when">očitano ${zhmsTime(readMs)}${age > 6 ? `; stanica tada već ${ageTxt} nije slala novo očitavanje, možda kasni ili ne radi` : ""}${r.origin.live ? "" : `; nije dostupno uživo, prikazan naš snimak od ${dmy(r.origin.when)}${ageNote(r.origin.when)}`}</span>
        ${lv && V.length > 2 ? levelSpark(V, lv.now) : ""}`;
    }
  }
}

/** 7-day water level line: one series, min and max named in text, the newest point marked. A plain picture with a text twin. */
function levelSpark(pts: Pt[], now: Pt): string {
  const W = 220, H = 36;
  const all = [...pts, now];
  const t0 = all[0][0], t1 = Math.max(...all.map((p) => p[0]));
  const vs = all.map((p) => p[1]);
  const lo = Math.min(...vs), hi = Math.max(...vs), rg = hi - lo || 1;
  const x = (t: number) => ((t - t0) / Math.max(1, t1 - t0)) * (W - 6) + 3;
  const y = (v: number) => H - 4 - ((v - lo) / rg) * (H - 10);
  let d = "", last = -Infinity;
  for (const p of pts) { d += `${p[0] - last > 3 * 3_600_000 ? "M" : "L"}${x(p[0]).toFixed(1)} ${y(p[1]).toFixed(1)}`; last = p[0]; }
  return `<svg class="lv" viewBox="0 0 ${W} ${H}" role="img" aria-label="Vodostaj zadnjih dana, od ${Math.round(lo)} do ${Math.round(hi)} cm"><title>Vodostaj: najniže ${Math.round(lo)} cm, najviše ${Math.round(hi)} cm</title><path d="${d}"/><circle cx="${x(now[0]).toFixed(1)}" cy="${y(now[1]).toFixed(1)}" r="2.6"/></svg>`;
}
