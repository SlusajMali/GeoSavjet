// The roof calculator (vol3, approved mockup design/previews/vol3/solar.html) built on real data: OSM footprints on a MapLibre map,
// PVGIS per point, and the law and money maths of analysis/roof.ts. Nothing here computes energy or limits on its own.
import "./roofcalc.css";
import type { FeatureCollection, MultiPolygon, Polygon } from "geojson";
import { geometryBounds } from "../../analysis/bounds";
import { kwpFromPanels, m2FromPanels, PANEL_M2, panelsFromKwp, panelsFromM2, parseTariff, roofEnergy, roofLimit, roofValueEur, type RoofLimitResult } from "../../analysis/roof";
import { fetchData } from "../../data/fetchData";
import { pvgisCalc, pvgisRetry, searchPlace, type Place } from "./api";
import { findSettlements, fold, loadMask, loadRoofs, loadSettlements, roofAspect, ROOF_CLASSES, type RoofBuilding, type Settlement } from "./roofdata";
import type { RoofMap } from "./roofmap";
import type { HouseModel } from "./house3d";
import { pointInPolys, polysFromGeoJSON } from "./model";

type Boundaries = FeatureCollection<Polygon | MultiPolygon, { slug: string; name: string }>;
interface PerKwp { yearKwh: number; monthly: number[] }

/** Recommended household price (controller, 2026-12-02): GlobalPetrolPrices, March 2026, EUR 0.103 per kWh, all included. */
export const PRICE_HINT = "0,10";
const PRICE_SRC = "https://www.globalpetrolprices.com/Montenegro/electricity_prices/";
const REGAGEN_2026 = "https://regagen.co.me/wp-content/uploads/2025/11/2025.11.21_CEDIS_Privremene-cijene-2026.pdf";
const LOSS = 14;
const MAX_PANELS = 130;
const MON = ["januaru", "februaru", "martu", "aprilu", "maju", "junu", "julu", "avgustu", "septembru", "oktobru", "novembru", "decembru"];
const KIND_WORD = { house: "Kuća", apartments: "Zgrada", other: "Objekat" } as const;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
export const num = (n: number, d = 0): string => {
  const [a, b] = Math.abs(n).toFixed(d).split(".");
  return (n < 0 ? "-" : "") + a.replace(/\B(?=(\d{3})+$)/g, ".") + (b ? "," + b : "");
};
const kwText = (v: number) => num(v, 2).replace(/,00$/, "").replace(/(,\d)0$/, "$1");
/** A number as people type it: "6,9", "6.9 kW", "0,10 €" (units and spaces dropped); NaN when empty or not a number. */
const clean = (s: string) => s.replace(/\s|kwp|kw|€|eur/gi, "").replace(",", ".");
const parse = (s: string) => (clean(s) ? Number(clean(s)) : NaN);
const panelWord = (n: number) => (n % 10 === 1 && n % 100 !== 11 ? "panel" : "panela");
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

const NO_GL_HOUSE = `<div class="rc-flat"><svg viewBox="0 0 120 90" aria-hidden="true"><path d="M10 48 60 14l50 34M22 40v40h76V40" fill="none" stroke="currentColor" stroke-width="3"/><path d="M34 31l26-17 26 17" fill="none" stroke="#5E9BD1" stroke-width="7"/></svg><p>Ovaj pregledač ne prikazuje 3D model. Račun ispod radi isto.</p></div>`;
const NO_GL_MAP = `<div class="rc-flat"><svg viewBox="0 0 120 90" aria-hidden="true"><path d="M8 70h104M20 70V44h22v26M52 70V30h26v40M88 70V50h16v20" fill="none" stroke="currentColor" stroke-width="3"/></svg><p>Ovaj pregledač ne prikazuje kartu. Upišite površinu krova u kalkulator.</p></div>`;

export interface RoofCalcOptions {
  /** open the ground-plant view (the old tool, today's behaviour) */
  openGround(): void;
}

export async function initRoofCalc(opts: RoofCalcOptions): Promise<void> {
  const st = {
    op: "", slug: "", place: "",
    pt: null as { lon: number; lat: number } | null,
    kind: "house" as "house" | "flat",
    n: 14, tilt: 30, side: 0,
    conn: "", tariff: PRICE_HINT,
    roofM2: undefined as number | undefined,
    footprint: null as RoofBuilding | null,
    override: false,
    per: null as PerKwp | null,
    /** PVGIS did not answer for the current point: no estimate is shown (real data only, no substitute) */
    pvErr: false,
    load: false,
  };
  let house: HouseModel | null = null;
  let map: RoofMap | null = null;
  let boundaries: Boundaries | null = null;
  let polys: Array<{ slug: string; name: string; p: ReturnType<typeof polysFromGeoJSON> }> = [];
  let settlements: Settlement[] = [];

  // ---- static pieces ----
  $("rc-ramp").innerHTML = ROOF_CLASSES.map((c) => `<i style="background:${c}"></i>`).join("");
  // class limits of the buildings in view, written at the seams between the swatches
  const legend = (br: number[]) => {
    const lg = $("rc-lg");
    lg.hidden = br.length < ROOF_CLASSES.length - 1;
    $("rc-ramp-l").innerHTML = br.map((b, i) => `<span style="left:${((i + 1) / ROOF_CLASSES.length) * 100}%">${num(b)}</span>`).join("");
    lg.setAttribute("aria-label", `Boja zgrade, pet razreda kWh godišnje po krovu: do ${num(br[0] ?? 0)}, pa do ${br.slice(1).map((b) => num(b)).join(", do ")}, i više od ${num(br[br.length - 1] ?? 0)}.`);
  };
  $<HTMLInputElement>("tf").value = st.tariff;
  $("kz-price").innerHTML = `Cijena struje: predlažemo ${PRICE_HINT} € po kWh, prosječnu cijenu za domaćinstva u Crnoj Gori, sve uključeno, za mart 2026, prema <a href="${PRICE_SRC}" target="_blank" rel="noopener">GlobalPetrolPrices</a> (0,103 €). Važeći cjenovnik EPCG-a za domaćinstva nismo našli na internetu, a dio za distribuciju za 2026. objavio je <a href="${REGAGEN_2026}" target="_blank" rel="noopener">REGAGEN</a>. Najtačnije je da upišete cijenu sa svog računa, a iznos u eurima ostaje procjena.`;

  // ---- 3D house, lazily ----
  const gl = $("gl");
  // three.js and the model start only when the model comes near the screen and the browser is idle (slow phones: about 9 s of script)
  const houseReady = new Promise<void>((go) => {
    const io = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) return;
      io.disconnect();
      if ("requestIdleCallback" in window) requestIdleCallback(() => go(), { timeout: 1500 }); else setTimeout(go, 200);
    }, { rootMargin: "300px 0px" });
    io.observe(gl);
  })
    .then(() => import("./house3d"))
    .then((m) => { house = m.createHouse(gl); update(); })
    .catch((e) => { console.warn("3D model off:", e); gl.innerHTML = NO_GL_HOUSE; });

  // ---- the numbers ----
  const limitOf = (): RoofLimitResult => {
    const c = parse(st.conn);
    return roofLimit({ kwp: kwpFromPanels(st.n), connectionKw: st.conn.trim() ? c : undefined, roofM2: st.roofM2, override: st.override });
  };

  function update(skip?: string): void {
    const L = limitOf();
    const n = st.n, kwp = kwpFromPanels(n), m2 = m2FromPanels(n);
    const put = (id: string, v: string) => { if (id !== skip) $<HTMLInputElement>(id).value = v; };
    put("m2", String(m2)); put("pn", String(n)); put("kw", num(kwp, 2));
    const r = $<HTMLInputElement>("r-m2");
    r.max = String(st.kind === "house" ? 120 : 260);
    r.value = String(m2);
    $<HTMLInputElement>("r-t").value = String(st.tilt);
    $<HTMLSelectElement>("sd").value = String(st.side);
    for (const e of [r, $<HTMLInputElement>("r-t")]) e.style.setProperty("--p", `${Math.min(100, ((+e.value - +e.min) / (+e.max - +e.min)) * 100)}%`);
    $("o-m2").textContent = `${m2} m²`;
    $("o-t").textContent = `${st.tilt}°`;
    $("t-l").textContent = st.kind === "house" ? "Nagib krova" : "Nagib panela";
    $("l-n").textContent = `${n} ${panelWord(n)}`;
    $("l-s").textContent = `${num(kwp, 2)} kWp`;
    house?.set({ kind: st.kind, panels: n, tilt: st.tilt, side: st.side });
    gl.setAttribute("aria-label", `Stakleni model, ${st.kind === "house" ? "kuća" : "zgrada"}, ${n} ${panelWord(n)}, nagib ${st.tilt} stepeni. Okreće se prevlačenjem.`);

    // roof hint: footprint, physical fit, or what to do first
    const hint = $("roofhint");
    hint.classList.toggle("bad", L.overRoof || L.status === "invalid");
    if (L.status === "invalid") hint.textContent = "Priključna snaga mora biti broj veći od nule, na primjer 6,9.";
    else if (L.overRoof && L.maxRoofM2 !== null) hint.textContent = `Na osnovu ove zgrade staje oko ${num(L.maxRoofM2)} m² panela, ovo je više.`;
    else if (st.footprint) hint.textContent = `Osnova zgrade oko ${num(st.footprint.m2)} m², ne krov. Za panele uzimamo oko 40 % osnove.`;
    else hint.textContent = "Kliknite kuću na karti ili upišite površinu.";

    // result: always for the power the person chose
    const res = $("rc-res");
    res.classList.toggle("wait", !st.per);
    ($("k").parentElement as HTMLElement).hidden = st.pvErr; // no number at all when PVGIS did not answer
    if (!st.per) {
      $("k").textContent = "…";
      $("rc-src").textContent = st.pvErr ? "PVGIS se trenutno ne javlja, pa ne računamo procjenu." : st.load ? "Pitam PVGIS za ovu tačku." : "Izaberite mjesto ili kuću na karti.";
      $("mb").innerHTML = "";
      $("best").textContent = "";
      $("eur").textContent = "";
    } else {
      const e = roofEnergy(st.per, kwp);
      $("k").textContent = num(e.yearKwh);
      $("rc-src").textContent = "procjena, PVGIS za ovu tačku";
      const hi = Math.max(...e.monthly, 1), lo = Math.min(...e.monthly);
            // twelve bars kept, only their scale changes, so a new power or tilt grows the bars instead of redrawing them
      const mb = $("mb");
      if (mb.children.length !== 12) mb.innerHTML = "<i></i>".repeat(12);
      e.monthly.forEach((v, i) => ((mb.children[i] as HTMLElement).style.transform = `scaleY(${Math.max(0.03, v / hi)})`));
      $("best").textContent = `Najviše u ${MON[e.monthly.indexOf(hi)]}, oko ${num(hi)} kWh, najmanje u ${MON[e.monthly.indexOf(lo)]}, oko ${num(lo)} kWh.`;
      const v = roofValueEur({ yearKwh: e.yearKwh, kwp, tariffEurPerKwh: parseTariff(clean(st.tariff)) });
      $("eur").innerHTML = v.reason === "net-billing"
        ? "Iznad 16 kW višak se obračunava po ugovoru, pa iznos u eurima ne računamo."
        : v.eur === null ? (st.tariff.trim() ? "Upišite cijenu veću od nule, na primjer 0,10." : "Bez cijene ne računamo iznos u eurima.")
        : `Oko <b>${num(v.eur)} €</b> godišnje po ovoj cijeni, ako svu struju potrošite sami.`;
    }
    const over = $("over");
    const tag = L.status === "over-connection" ? "iznad priključka" : L.status === "over-50" ? "iznad 50 kW" : L.status === "over-16" ? "iznad 16 kW" : "";
    over.hidden = !tag;
    over.textContent = tag;

    // the limit popup: only for the law (Art. 62) and the billing steps (Art. 66), never for the roof size
    const lim = $("lim");
    const wasOpen = !lim.hidden;
    if (L.needsConfirm) {
      const back = panelsFromM2(L.status === "over-connection" ? (L.maxLegalM2 ?? 0) : L.recommendedM2);
      if (L.status === "over-connection") {
        $("lim-h").textContent = `Vaš priključak dozvoljava ${kwText(parse(st.conn))} kW`;
        $("lim-p").textContent = `Izabrali ste ${num(kwp, 2)} kWp. Elektrana jača od priključne snage objekta nije dozvoljena.`;
        $("lim-law").textContent = "Zakon o obnovljivim izvorima energije, član 62.";
      } else if (L.status === "over-50") {
        $("lim-h").textContent = "Iznad 50 kW važi drugi postupak";
        $("lim-p").textContent = `Izabrali ste ${num(kwp, 2)} kWp. Do 16 kW važi neto mjerenje, od 16 do 50 kW neto obračun, a iznad 50 kW elektrana radi kao proizvođač za tržište.`;
        $("lim-law").textContent = "Zakon o obnovljivim izvorima energije, član 66.";
      } else {
        $("lim-h").textContent = "Iznad 16 kW prestaje neto mjerenje";
        $("lim-p").textContent = `Izabrali ste ${num(kwp, 2)} kWp. Do 16 kW važe jednostavno priključenje i neto mjerenje, iznad toga višak se obračunava po ugovoru.`;
        $("lim-law").textContent = "Zakon o obnovljivim izvorima energije, član 66.";
      }
      $("lim-ok").textContent = `Vrati na ${back} ${panelWord(back)}`;
      $("lim-ok").dataset.n = String(back);
    }
    lim.hidden = !L.needsConfirm;
    if (L.needsConfirm && !wasOpen && skip === undefined) $("lim-ok").focus({ preventScroll: true });
  }

  function setPanels(n: number, skip?: string): void {
    const before = limitOf().status;
    st.n = Math.max(1, Math.min(MAX_PANELS, Math.round(n) || 1));
    if (limitOf().status !== before) st.override = false; // "Ipak izračunaj" holds only for the warning it answered
    update(skip);
  }
  $("lim-ok").onclick = () => { st.override = false; setPanels(Number($("lim-ok").dataset.n)); $("r-m2").focus({ preventScroll: true }); };
  $("lim-go").onclick = () => { st.override = true; update(); $("r-m2").focus({ preventScroll: true }); };

  const inp = (id: string) => $<HTMLInputElement>(id);
  inp("r-m2").oninput = () => setPanels(+inp("r-m2").value / PANEL_M2);
  inp("m2").oninput = () => { if (+inp("m2").value >= PANEL_M2) setPanels(panelsFromM2(+inp("m2").value), "m2"); };
  inp("pn").oninput = () => { if (+inp("pn").value >= 1) setPanels(+inp("pn").value, "pn"); };
  inp("kw").oninput = () => { const v = parse(inp("kw").value); if (v > 0) setPanels(Math.max(1, panelsFromKwp(v)), "kw"); };
  for (const id of ["m2", "pn", "kw"]) inp(id).onchange = () => update();
  let pvTimer = 0;
  const pvLater = () => { clearTimeout(pvTimer); pvTimer = window.setTimeout(() => void runPv(), 350); };
  inp("r-t").oninput = () => { st.tilt = +inp("r-t").value; update(); pvLater(); };
  $<HTMLSelectElement>("sd").onchange = () => { st.side = +$<HTMLSelectElement>("sd").value; update(); pvLater(); };
  inp("cp").oninput = () => { st.conn = inp("cp").value; st.override = false; update("cp"); };
  inp("tf").oninput = () => { st.tariff = inp("tf").value; update("tf"); };

  function setKind(k: "house" | "flat"): void {
    st.kind = k;
    document.querySelectorAll<HTMLElement>("[data-k]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.k === k)));
  }
  document.querySelectorAll<HTMLButtonElement>("[data-k]").forEach((b) => (b.onclick = () => {
    if (b.dataset.k === st.kind) return;
    setKind(b.dataset.k as "house" | "flat");
    st.roofM2 = undefined; st.footprint = null; st.override = false;
    st.tilt = st.kind === "house" ? 30 : 15;
    if (st.kind === "house") st.n = Math.min(st.n, 60);
    map?.select(null);
    update();
    pvLater();
  }));

  // ---- PVGIS per point ----
  let pvRun = 0;
  const retry = document.createElement("button");
  retry.type = "button";
  retry.className = "btn ghost";
  retry.textContent = "Pokušaj ponovo";
  retry.hidden = true;
  $("rc-src").parentElement!.after(retry);
  retry.addEventListener("click", () => { pvgisRetry(); void runPv(); });
  async function runPv(): Promise<void> {
    if (!st.pt) return update();
    const run = ++pvRun;
    const { lat, lon } = st.pt;
    st.load = true;
    update();
    // the old answer was for another point, tilt or direction, so it is not shown while PVGIS answers
    st.per = null;
    st.pvErr = false;
    retry.hidden = true;
    update();
    const params = { angle: st.tilt, aspect: st.side, loss: LOSS };
    let per: PerKwp | null = null;
    // one automatic retry; then a plain message and a button, never numbers from somewhere else
    for (let attempt = 0; attempt < 2 && !per; attempt++) {
      try {
        if (attempt) pvgisRetry();
        const r = await pvgisCalc(lat, lon, params);
        per = { yearKwh: r.yearKwh, monthly: r.monthly };
      } catch (err) {
        console.warn(`PVGIS roof call failed (attempt ${attempt + 1}):`, err);
      }
      if (run !== pvRun) return;
    }
    st.per = per;
    st.pvErr = !per;
    st.load = false;
    retry.hidden = !!per;
    update();
  }

  // ---- places ----
  const muniAt = (lon: number, lat: number) => polys.find((m) => pointInPolys(lon, lat, m.p)) ?? null;
  async function ensureRoofs(slug: string): Promise<void> {
    if (!map || map.loaded === slug) return;
    try { await map.setRoofs(await loadRoofs(slug)); } catch (e) { console.warn("roofs", slug, e); note("Zgrade za ovu opštinu se nisu učitale. Račun radi i bez njih."); }
  }
  function setPoint(lon: number, lat: number, name: string, fly = true): void {
    st.pt = { lon, lat };
    st.place = name;
    $<HTMLInputElement>("mj").value = name;
    const m = muniAt(lon, lat);
    if (m) { st.op = m.name; st.slug = m.slug; $<HTMLInputElement>("op").value = m.name; void ensureRoofs(m.slug); }
    if (fly) map?.flyTo(lon, lat, 16);
    map?.setLabel(name, lon, lat);
    void runPv();
  }
  function setOp(name: string): void {
    const m = polys.find((x) => x.name === name);
    if (!m) return;
    st.op = m.name; st.slug = m.slug;
    $<HTMLInputElement>("op").value = m.name;
    const big = findSettlements(settlements.filter((s) => s.municipality === m.name), "", undefined, 1)[0];
    if (big) setPoint(big.lon, big.lat, big.name);
    else {
      const f = boundaries!.features.find((x) => x.properties.slug === m.slug)!;
      map?.fitBounds(geometryBounds(f.geometry as never));
      void ensureRoofs(m.slug);
    }
  }
  $("nx").onclick = () => {
    const list = map?.inView() ?? [];
    if (!list.length) { note("U ovom prikazu nema zgrada. Približite se naselju."); return; }
    const i = st.footprint ? list.findIndex((b) => b.id === st.footprint!.id) : -1;
    const b = list[(i + 1) % list.length];
    map?.select(b.id);
    pick(b);
    map?.flyTo(b.lon, b.lat, Math.max(17, map.map.getZoom()));
  };
  function pick(b: RoofBuilding): void {
    setKind(b.kind === "apartments" ? "flat" : "house");
    st.footprint = b;
    st.roofM2 = Math.max(PANEL_M2, b.m2);
    st.override = false;
    // a click never opens the limit popup by itself: start at the net metering maximum or the usable roof, whichever is smaller
    const L = roofLimit({ kwp: 1, connectionKw: st.conn.trim() ? parse(st.conn) : undefined, roofM2: st.roofM2 });
    st.n = Math.max(1, Math.min(MAX_PANELS, panelsFromM2(b.m2 * 0.4), panelsFromM2(L.recommendedM2 || PANEL_M2)));
    st.tilt = st.kind === "house" ? 30 : 15;
    st.side = st.kind === "house" ? roofAspect(b.az) : 0;
    setPoint(b.lon, b.lat, st.place || st.op, false);
    map?.setLabel(null);
  }

  // ---- combos: settlements first, then Photon ----
  type Hit = { label: string; detail?: string; run(): void };
  function combo(id: string, find: (q: string, paint: (h: Hit[], extra?: string) => void) => void, none: string): void {
    const input = inp(id), ul = $(id + "-l");
    let hits: Hit[] = [], at = -1;
    const paint = (h: Hit[], extra = "") => {
      hits = h;
      at = Math.min(at, h.length - 1);
      ul.innerHTML = h.map((x, i) => `<li role="option" id="${id}-${i}" aria-selected="${i === at}">${esc(x.label)}${x.detail ? `<small>${esc(x.detail)}</small>` : ""}</li>`).join("")
        + (h.length ? "" : `<li class="no" role="option" aria-disabled="true" aria-selected="false">${none}</li>`)
        + (extra ? `<li class="no" role="option" aria-disabled="true" aria-selected="false">${extra}</li>` : "");
      input.setAttribute("aria-activedescendant", at >= 0 ? `${id}-${at}` : "");
      (ul.children[at] as HTMLElement | undefined)?.scrollIntoView({ block: "nearest" });
    };
    const show = (on: boolean) => { ul.hidden = !on; input.setAttribute("aria-expanded", String(on)); };
    const open = (q: string) => { at = q ? 0 : -1; find(q, paint); show(true); };
    const take = (i: number) => { const h = hits[i]; if (!h) return; show(false); h.run(); };
    input.addEventListener("focus", () => input.select());
    input.addEventListener("click", () => { if (ul.hidden) open(""); });
    input.addEventListener("input", () => open(input.value));
    input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (ul.hidden) return open("");
        at = Math.max(0, Math.min(hits.length - 1, at + (e.key === "ArrowDown" ? 1 : -1)));
        paint(hits);
      } else if (e.key === "Enter") { e.preventDefault(); if (!ul.hidden) take(Math.max(0, at)); }
      else if (e.key === "Escape") { if (!ul.hidden) e.stopPropagation(); show(false); }
    });
    input.addEventListener("blur", () => { show(false); input.value = id === "op" ? st.op : st.place; });
    ul.addEventListener("pointerdown", (e) => e.preventDefault()); // keep focus in the field
    ul.addEventListener("click", (e) => { const l = (e.target as HTMLElement).closest("li:not(.no)"); if (l) take([...ul.children].indexOf(l)); });
  }
  combo("op", (q, paint) => paint(polys.filter((m) => fold(m.name).includes(fold(q))).map((m) => ({ label: m.name, run: () => setOp(m.name) }))), "Nema te opštine.");
  let photon: AbortController | null = null;
  let photonTimer = 0;
  combo("mj", (q, paint) => {
    const local = findSettlements(settlements.filter((s) => !st.op || s.municipality === st.op || s.municipality === null), q, undefined, 8)
      .map((s): Hit => ({ label: s.name, detail: s.municipality ?? undefined, run: () => setPoint(s.lon, s.lat, s.name) }));
    paint(local, q.trim().length >= 3 ? "Tražim adresu…" : "");
    clearTimeout(photonTimer);
    photon?.abort();
    if (q.trim().length < 3) return;
    photonTimer = window.setTimeout(() => {
      photon = new AbortController();
      searchPlace(`${q} ${st.op}`.trim(), photon.signal)
        .then((ps: Place[]) => {
          const seen = new Set(local.map((h) => fold(h.label)));
          const more = ps.filter((p) => !seen.has(fold(p.name))).map((p): Hit => ({ label: p.name, detail: p.detail, run: () => setPoint(p.lon, p.lat, p.name) }));
          paint([...local, ...more]);
        })
        .catch(() => paint(local, local.length ? "" : "Adresu sada ne možemo potražiti, izaberite naselje sa liste."));
    }, 280);
  }, "Nema takvog naselja u ovoj opštini.");
  $("srch").onsubmit = (e) => e.preventDefault();

  // ---- Kako znamo, notes ----
  const kz = $("kz"), kzb = $("kz-b");
  const showKz = (on: boolean) => { kzb.hidden = !on; kz.setAttribute("aria-expanded", String(on)); (on ? kzb : kz).focus({ preventScroll: true }); };
  kz.onclick = () => showKz(kzb.hidden === true);
  $("kz-x").onclick = () => showKz(false);
  addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (!$("lim").hidden) $("lim-ok").click();
    else if (!kzb.hidden) showKz(false);
  });
  let noteT = 0;
  function note(t: string): void {
    const el = $("rc-note");
    el.textContent = t;
    el.hidden = false;
    clearTimeout(noteT);
    noteT = window.setTimeout(() => (el.hidden = true), 7000);
  }

  // ---- the ground plant stays as a side option ----
  const ground = (on: boolean) => {
    $("ground").hidden = !on;
    $("side").hidden = on;
    $("rc-map").classList.toggle("gopen", on);
    $("side").setAttribute("aria-expanded", String(on));
    (on ? $("gx") : $("side")).focus({ preventScroll: true });
  };
  $("side").onclick = () => ground(true);
  $("gx").onclick = () => ground(false);
  $("g-open").onclick = () => opts.openGround();
  const small = matchMedia("(max-width:860px)");
  const move = () => {
    const to = small.matches ? $("rc") : $("rc-map");
    to.append($("side"), $("ground"));
  };
  small.addEventListener("change", move);
  move();

  // ---- the map ----
  const tip = $("tip");
  try {
    const { RoofMap } = await import("./roofmap");
    map = new RoofMap($("rc-mapgl"), {
      onPick: (b) => pick(b),
      onHover: (b, x, y) => {
        tip.hidden = !b;
        if (!b) return;
        tip.textContent = `${KIND_WORD[b.kind]}, ${b.kwh === null ? "prinos ne vidimo" : `oko ${num(b.kwh)} kWh godišnje`}`;
        const w = $("rc-map").clientWidth;
        tip.style.transform = `translate(${Math.max(8, Math.min(x + 14, w - tip.offsetWidth - 8))}px,${y - 46 < 4 ? y + 18 : y - 46}px)`;
      },
      onMove: (lon, lat, zoom) => {
        if (zoom < 12) return;
        const m = muniAt(lon, lat);
        if (m && m.slug !== map?.loaded) { st.op = m.name; st.slug = m.slug; inp("op").value = m.name; void ensureRoofs(m.slug); }
      },
      onBaseFail: () => note("Podloga karte se nije učitala. Zgrade i račun rade dalje."),
      onClasses: legend,
    });
    new ResizeObserver(() => map?.resize()).observe($("rc-mapgl"));
    if (import.meta.env.DEV) (window as unknown as { __rc: unknown }).__rc = { map, st, pick: (b: RoofBuilding) => pick(b), setPanels: (n: number) => setPanels(n) };
  } catch (e) {
    console.warn("map off:", e);
    $("rc-mapgl").innerHTML = NO_GL_MAP;
    $("nx").hidden = true;
    $("rc-lg").hidden = true;
  }

  // ---- data, then the first place ----
  update();
  const [b, s] = await Promise.all([
    fetchData("/data/boundaries.json").then((r) => r.json() as Promise<Boundaries>),
    loadSettlements().catch(() => [] as Settlement[]),
  ]);
  boundaries = b;
  settlements = s;
  // dev-only worst case (break-ui): ?data=worst puts the longest real-shaped names and a no-yield building in reach
  if (import.meta.env.DEV && new URLSearchParams(location.search).get("data") === "worst")
    settlements = [
      { name: "Gornji Kokoti i Donji Kokoti kod Golubovaca u opštini Zeta", municipality: "Podgorica", lon: 19.27322, lat: 42.45633, buildings: 99999 },
      { name: "Đ", municipality: "Podgorica", lon: 19.28614, lat: 42.44427, buildings: 99998 },
      ...s,
    ];
  polys = b.features.map((f) => ({ slug: f.properties.slug, name: f.properties.name, p: polysFromGeoJSON({ features: [f] }) }))
    .sort((x, y) => x.name.localeCompare(y.name, "bs"));
  loadMask().then((m) => map?.setMask(m)).catch((e) => console.warn("settlement mask", e));
  setOp("Podgorica");
  await houseReady;
}
