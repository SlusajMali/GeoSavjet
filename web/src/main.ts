// Pametna poljoprivreda: crop, municipality, choice, search transition (clouds), result map with zone cards, GEO Savjetnik.
// One long page of full-screen steps: later steps stay hidden until reached, back links scroll up, no "Next" buttons.
import "maplibre-gl/dist/maplibre-gl.css";
import "./map/worker";
import { initShell, MY_PARCEL_HASH } from "./site/shell";
import { initGeo } from "./site/geo";
import "./site/poljoprivreda.css";
import { loadAdvisory, loadBoundaries } from "./data/extras";
import { browserSource, loadIndex } from "./data/suitability";
import { renderCrops, selectCropTile } from "./ui/crops";
import { createCurtain } from "./ui/curtain";
import { $, h, wait } from "./ui/dom";
import { openGeo, setGeoContext } from "./site/geo-hook";
import { parcelContext } from "./agent/parcel-context";
import { initMunicipalityPicker } from "./ui/municipality";
import { REGION_NAME, REGION_PHOTO, cropPhoto, regionOf, type Region } from "./ui/regions";
import { createResultView, type Mode } from "./ui/result";
import { mountMojaParcela } from "./ui/mojaparcela";
import { browserStorage, type KeyValue } from "./agent/history";
import { parcelStore } from "./data/parcels";
import { diaryStore } from "./data/diary";

// the band slides down first, then the first section opens under it (same as the landing choice screen)
const shell = initShell({ active: "poljoprivreda", locked: false });
setTimeout(() => shell.setLocked(true), 140);
document.getElementById("page")?.classList.add("opening");
initGeo();

const params = new URLSearchParams(location.search);
// dev hooks for screenshots: ?kultura=vinova_loza&opstina=podgorica&korak=izbor|rezultat|nema|parcela|popup|geo|oblaci&napredak=2, ?korak=mojaparcela,
// &korak=rezultat&tacka=<lon>,<lat> opens the card of that point
const step = params.get("korak");

const choice: { cropId: string | null; slug: string | null; mode: Mode } = { cropId: null, slug: null, mode: "areas" };

const section = (id: string) => $(`#${id}`);
const hide = (...ids: string[]) => ids.forEach((id) => { section(id).hidden = true; });

function go(id: string, immediate = false) {
  const el = section(id);
  el.hidden = false;
  if (step && immediate) {
    // screenshot hook: headless captures start at the top of the page, so the steps above are taken out of the flow
    for (const s of ["kultura", "opstina", "izbor", "rezultat", "parcela"]) { if (s === id) break; section(s).hidden = true; }
    window.scrollTo(0, 0);
  } else if (immediate) {
    if (shell.lenis) shell.lenis.scrollTo(el, { immediate: true, force: true });
    else window.scrollTo({ top: el.getBoundingClientRect().top + scrollY, behavior: "instant" });
  } else {
    // the section was hidden a moment ago: let Lenis re-measure the page first, otherwise the first click scrolls to a stale limit and a second click is needed
    shell.lenis?.resize();
    requestAnimationFrame(() => { shell.lenis?.resize(); shell.scrollTo(el); });
  }
  const heading = el.querySelector<HTMLElement>("h1, h2");
  setTimeout(() => heading?.focus({ preventScroll: true }), immediate ? 0 : 900);
}

async function boot() {
  const source = browserSource();
  const [index, boundaries, advisory] = await Promise.all([loadIndex(source), loadBoundaries(), loadAdvisory()]);
  const cropLabel = (id: string) => index.crops.find((c) => c.id === id)?.label ?? id;

  // ---- step 1: crops
  const grid = $("#crop-grid");
  renderCrops(grid, index.crops, (id) => pickCrop(id), index.coming_soon);

  // ---- step 2: municipality, with the region photo behind it
  const opstina = section("opstina");
  opstina.querySelectorAll<HTMLElement>(".bgp i[data-r]").forEach((i) => {
    i.style.backgroundImage = `url(${REGION_PHOTO[i.dataset.r as Region]})`;
  });
  let hovered: string | null = null;
  const regionTag = $("#region-tag");
  let leaveTimer = 0;
  const paintRegion = () => {
    const slug = hovered ?? choice.slug;
    const region = slug ? regionOf(slug) : "";
    // same region: no write, so the photo crossfade (and 25 backdrop blurs over it) never restarts
    if (opstina.dataset.region !== region) opstina.dataset.region = region;
    regionTag.textContent = slug ? `${picker.name(slug).toUpperCase()} · ${REGION_NAME[regionOf(slug)].toUpperCase()}` : "";
  };
  const picker = initMunicipalityPicker(boundaries, $("#muni-list"), $("#muni-map"), {
    onPick: (slug) => { clearTimeout(leaveTimer); hovered = null; pickMunicipality(slug); },
    // leaving fires between neighbouring buttons and map shapes; wait a beat so the photo does not fade out and back
    onHover: (slug) => {
      clearTimeout(leaveTimer);
      if (slug) { hovered = slug; paintRegion(); }
      else leaveTimer = window.setTimeout(() => { hovered = null; paintRegion(); }, 180);
    },
  });

  // ---- search transition and result
  const curtain = createCurtain({ inertTargets: () => [$("#page"), shell.header], lenis: () => shell.lenis });
  let result!: ReturnType<typeof createResultView>;
  result = createResultView({
    source, index, boundaries, advisory,
    // the suggestion link: stay on the result, the clouds close over it at once, the new result opens behind them (no stop at the choice screen)
    onChangeMunicipality: (slug) => { picker.select(slug); pickMunicipality(slug, true, true); void search(choice.mode, true); },
    onOpenParcel: (id) => mp.open(id),
  });

  // "Moja parcela". The ?korak=mojaparcela hook keeps its demo parcel in memory, nothing is written to the visitor's storage.
  const memory = new Map<string, string>();
  const memoryKv: KeyValue = { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => void memory.set(k, v), removeItem: (k) => void memory.delete(k) };
  const known = (p: { cropId: string; slug: string }) => index.crops.some((c) => c.id === p.cropId) && index.municipalities.some((m) => m.slug === p.slug);
  const mpStore = parcelStore(step === "mojaparcela" ? memoryKv : browserStorage());
  let paintBack = () => {};
  const mp = mountMojaParcela(section("parcela"), {
    store: mpStore,
    diary: diaryStore(step === "mojaparcela" ? memoryKv : browserStorage()),
    cropLabel, muniName: (slug) => picker.name(slug), known, shell, onChange: () => paintBack(),
    go: (id) => go(id, step === "mojaparcela"),
  });

  // GEO (corner launcher on every page) sees the open Moja parcela (outline, area, zones), or the result the visitor is looking at
  setGeoContext(() => (!section("parcela").hidden ? parcelContext(mpStore.active(), { crop: cropLabel, muni: (slug) => picker.name(slug) })
    : section("rezultat").hidden ? undefined : result.getContext()));

  function pickCrop(id: string, immediate = false) {
    choice.cropId = id;
    selectCropTile(grid, id);
    hide("izbor", "rezultat");
    mp.close(); // hides #parcela and drops its pending forecast
    result.closeCard(); // also stops the open card's satellite reads
    $("#op-crop").textContent = `Kultura: ${cropLabel(id)}`;
    paintRegion();
    section("opstina").hidden = false;
    requestAnimationFrame(() => picker.mount());
    go("opstina", immediate);
  }

  function pickMunicipality(slug: string, immediate = false, stay = false) {
    choice.slug = slug;
    if (!stay) hide("rezultat");
    mp.close();
    result.closeCard();
    paintRegion();
    $("#iz-sel").textContent = `${cropLabel(choice.cropId!)}, ${picker.name(slug)}`;
    $("#iz-bg").style.setProperty("--photo", `url(${cropPhoto(choice.cropId!)})`);
    $("#iz-msg").hidden = true;
    if (!stay) go("izbor", immediate);
  }

  let searching = false;
  /** `curtainNow`: the clouds close at once instead of after 400 ms (the visitor is already looking at a result, which must not show the next one half-loaded) */
  async function search(mode: Mode, curtainNow = false) {
    if (searching || !choice.cropId || !choice.slug) return;
    searching = true;
    choice.mode = mode;
    if (step === "oblaci") document.body.classList.add("pin-curtain");
    $("#iz-msg").hidden = true;
    document.querySelectorAll<HTMLElement>(".choice").forEach((b) => { b.setAttribute("aria-busy", "true"); b.toggleAttribute("data-chosen", b.dataset.mode === mode); });
    let cancelled = false;
    let stage = 0;
    let curtained = false;
    let slowTimer = 0;
    curtain.onCancel(() => { cancelled = true; });
    const work = result.prepare(choice.cropId, choice.slug, mode, {
      // the ?korak=oblaci hook holds the ring at ?napredak, so later real stages must not move it
      stage: (n) => { stage = n; if (curtained && step !== "oblaci") curtain.setStage(n); },
      cancelled: () => cancelled,
    });
    // a failed or cancelled run must not leave an unhandled rejection while the curtain is still closing
    const settled = work.then(() => true, () => false);
    try {
      // design/motion.md 7.8: no curtain when the work is ready within 400 ms
      const hook = !!step && step !== "oblaci"; // screenshot hooks skip the curtain: headless capture cannot follow its animation
      if (!hook && (curtainNow || (await Promise.race([settled, wait(400).then(() => null)])) === null)) {
        curtained = true;
        await curtain.close();
        curtain.setStage(stage);
        if (step === "oblaci") { curtain.setStage(Number(params.get("napredak") ?? 2)); return; } // screenshot hook: keep the curtain closed
        slowTimer = window.setTimeout(() => curtain.setSlow(true), 8000);
      }
      const ready = await Promise.race([work, wait(30_000).then(() => { throw new Error("Učitavanje traje predugo"); })]);
      clearTimeout(slowTimer);
      if (!ready || cancelled) {
        // behind the clouds: the half-prepared result leaves, the choice screen is back, then the clouds open
        hide("rezultat");
        go("izbor", true);
        if (curtained) await curtain.open(true);
        return;
      }
      if (curtained) {
        go("rezultat", true); // behind the clouds
        const opening = curtain.open();
        await wait(350);
        result.reveal(); // the flight starts while the clouds are half open
        await opening;
        $("#h-rezultat").focus({ preventScroll: true });
      } else if (hook) {
        go("rezultat", true);
        result.reveal();
      } else {
        go("rezultat");
        setTimeout(() => result.reveal(), 700);
      }
    } catch (error) {
      console.error(error);
      cancelled = true; // the timed-out search stops at its next step
      clearTimeout(slowTimer);
      const msg = $("#iz-msg");
      msg.textContent = "Nešto nije u redu s učitavanjem podataka. Pokušajte ponovo.";
      msg.hidden = false;
      hide("rezultat");
      go("izbor", true);
      if (curtained) await curtain.open(true);
    } finally {
      document.querySelectorAll<HTMLElement>(".choice").forEach((b) => { b.removeAttribute("aria-busy"); b.removeAttribute("data-chosen"); });
      searching = false;
    }
  }

  document.querySelectorAll<HTMLButtonElement>(".choice").forEach((b) => b.addEventListener("click", () => void search(b.dataset.mode as Mode)));
  document.querySelectorAll<HTMLAnchorElement>("[data-back]").forEach((a) =>
    a.addEventListener("click", (e) => { e.preventDefault(); result.closeCard(); go(a.dataset.back!); if (a.dataset.back === "opstina") requestAnimationFrame(() => picker.mount()); }),
  );

  // "Moja parcela": a parcel remembered in this browser (localStorage) opens straight from the first step.
  // The button reads the store when it is clicked and repaints after every open, close, forget and save.
  const backBtn = h("button", { class: "btn ghost", attrs: { type: "button" } });
  const backBox = h("p", { class: "pc-back" }, backBtn);
  $("#kultura .lead").after(backBox);
  paintBack = () => {
    const s = mpStore.active();
    const ok = !!s && known(s);
    backBox.hidden = !ok;
    if (ok) backBtn.textContent = `Moja parcela: ${cropLabel(s.cropId)}, ${picker.name(s.slug)}`;
  };
  backBtn.addEventListener("click", () => { const s = mpStore.active(); if (s && known(s)) mp.open(s.id); else paintBack(); });
  paintBack();

  // header tab "Moja parcela": the last saved parcel, or the crop choice when there is none
  const openMine = () => {
    const s = mpStore.active();
    if (s && known(s)) mp.open(s.id);
    else go("kultura");
  };
  const mpTab = document.querySelector(".mp-tab");
  mpTab?.addEventListener("click", (e) => { e.preventDefault(); openMine(); });
  if (location.hash === MY_PARCEL_HASH && step !== "mojaparcela") openMine();
  // back/forward and a hand-typed hash open it too
  addEventListener("hashchange", () => { if (location.hash === MY_PARCEL_HASH) openMine(); });
  // aria-current follows the parcel view: the tab while it is open, Pametna poljoprivreda otherwise
  const cropsTab = document.querySelector<HTMLElement>('.opts a.on');
  new MutationObserver(() => {
    const open = !section("parcela").hidden;
    if (open) { cropsTab?.removeAttribute("aria-current"); mpTab?.setAttribute("aria-current", "page"); }
    else { mpTab?.removeAttribute("aria-current"); cropsTab?.setAttribute("aria-current", "page"); }
  }).observe(section("parcela"), { attributes: true, attributeFilter: ["hidden"] });

  if (step === "mojaparcela") {
    const mem = parcelStore(memoryKv);
    // dev-only worst case for break-ui: ?najgore=1 is 50 parcels and a 60-character name on a crop without rules,
    // ?poligon=1 gives the demo parcel an outline (zone map), ?najgore=zapis is an olive parcel with storage that refuses writes once it is open
    const worst = params.get("najgore");
    if (worst) for (let i = 0; i < 49; i++) mem.save({ name: i % 3 ? undefined : `Parcela ${i + 1}`, cropId: index.crops[i % index.crops.length].id, slug: index.municipalities[i % index.municipalities.length].slug, lon: 19 + (i % 7) / 10, lat: 42 + (i % 5) / 10 });
    const demo = mem.save(worst
      ? { name: "Ljetnjikovacivinogradaikrajnjepoljeispodbrdom Šđčćž Županija".slice(0, 60), cropId: worst === "zapis" ? "maslina" : "tresnja", slug: "podgorica", lon: 19.26, lat: 42.4 }
      : { name: "Vinograd kod Golubovaca", cropId: "vinova_loza", slug: "podgorica", lon: 19.26, lat: 42.40, ...(import.meta.env.DEV && params.get("poligon") ? { polygon: [[19.2585, 42.3992], [19.2612, 42.3990], [19.2618, 42.4006], [19.2598, 42.4012], [19.2582, 42.4005]] as [number, number][] } : {}) });
    if (demo) mp.open(demo.id);
    if (worst === "zapis") memoryKv.setItem = () => { throw new Error("blocked"); };
  }

  // arriving from the landing page with ?kultura=<id> starts at the municipality step
  const wanted = params.get("kultura");
  if (wanted && index.crops.some((c) => c.id === wanted)) {
    pickCrop(wanted, true);
    const slug = params.get("opstina");
    if (slug && index.municipalities.some((m) => m.slug === slug)) {
      picker.select(slug);
      if (step !== "opstina") pickMunicipality(slug, true);
      else { choice.slug = slug; paintRegion(); }
      if (step === "rezultat" || step === "popup" || step === "geo" || step === "nema" || step === "oblaci") await search("areas");
      if (step === "parcela") await search("parcel");
      if (step === "popup") { await wait(600); result.openBestZone(); }
      // ?tacka=19.10,42.10: the card of that point (a masked cell, a cell outside the zones), as a click would open it
      const at = params.get("tacka")?.split(",").map(Number);
      if (step === "rezultat" && at?.length === 2 && at.every(Number.isFinite)) { await wait(Number(params.get("cekaj") ?? 600)); result.inspectAt(at[0], at[1]); } // &cekaj=<ms>: wait for the neighbours
      if (step === "geo") { await wait(600); openGeo(); }
    }
  }
}

boot().catch((error) => {
  console.error(error);
  $("#crop-grid").replaceChildren(h("p", { class: "lead", text: "Podaci se nisu učitali. Osvježite stranicu ili pokušajte kasnije." }));
});
