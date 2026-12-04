import "../site/solarni/solarni.css";
import { initShell } from "../site/shell";
import { splitLetters } from "../site/solarni/letters";
import { loadSolarData } from "../site/solarni/data";
import { initSolarTool } from "../site/solarni/ui";
import { initRoofCalc } from "../site/solarni/roofcalc";

// headings first, so the shell's reveal observer finds them already split
document.querySelectorAll<HTMLElement>("#h-hero, #h-tool, #h-proof, #h-krov").forEach((h) => splitLetters(h));
const shell = initShell({ active: "solarni", locked: true, cue: false });
const comp = document.querySelector<HTMLElement>(".comp");
requestAnimationFrame(() => comp?.classList.add("go"));

const el = (id: string) => document.getElementById(id) as HTMLElement;
/** The roof calculator is the page; the ground-plant tool (today's behaviour) is the side view. */
function view(v: "roof" | "ground"): void {
  const roof = v === "roof";
  el("rc").hidden = !roof;
  el("alat").hidden = roof;
  el("krov-info").hidden = !roof;
  el("detalji").hidden = roof;
  scrollTo({ top: 0 });
  (roof ? el("side") : el("modesw").querySelector<HTMLElement>("[data-mode=ground]"))?.focus({ preventScroll: true });
}

// The ground tool (its map, the 700 KB yield grid, the hexagons) is the hidden side view: it starts only when it is needed, so the roof
// calculator is usable at once on a slow phone (Lighthouse 2026-12-04: up to 34 s of blocked main thread when everything started on load).
// Triggers: the "Elektrana na zemlji" button, a link to one of its parts, or the proof section coming near (it is filled by the same tool).
let ground: Promise<void> | null = null;
function startGround(): Promise<void> {
  ground ??= loadSolarData()
    .then((data) => {
      initSolarTool(data, shell, { onRoof: () => view("roof") });
      // the ground tool starts in its own mode; the page still shows the calculator unless the ground view was asked for
      el("krov-info").hidden = !el("alat").hidden;
      el("detalji").hidden = el("alat").hidden;
    })
    .catch((err) => {
      console.error(err);
      const c = document.getElementById("controls");
      if (c) c.innerHTML = `<h3>Podaci se nisu učitali</h3><p class="note">Osvježite stranicu. Ako se ponovi, provjerite vezu s internetom.</p>`;
    });
  return ground;
}

initRoofCalc({ openGround: () => { view("ground"); void startGround(); } }).catch((err) => console.error(err));

const GROUND_PARTS = ["alat", "detalji"];
const fromHash = () => {
  const id = location.hash.slice(1);
  if (GROUND_PARTS.includes(id)) { view("ground"); void startGround().then(() => el(id).scrollIntoView()); }
  else if (id === "provjera") void startGround().then(() => el(id).scrollIntoView());
};
fromHash();
addEventListener("hashchange", fromHash);
const near = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { near.disconnect(); void startGround(); } }, { rootMargin: "300px 0px" });
near.observe(el("provjera"));
