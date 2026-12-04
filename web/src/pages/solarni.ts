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

initRoofCalc({ openGround: () => view("ground") }).catch((err) => console.error(err));

loadSolarData()
  .then((data) => {
    initSolarTool(data, shell, { onRoof: () => view("roof") });
    // the ground tool starts in its own mode; the page still shows the calculator
    el("krov-info").hidden = !el("alat").hidden;
    el("detalji").hidden = el("alat").hidden;
  })
  .catch((err) => {
    console.error(err);
    const c = document.getElementById("controls");
    if (c) c.innerHTML = `<h3>Podaci se nisu učitali</h3><p class="note">Osvježite stranicu. Ako se ponovi, provjerite vezu s internetom.</p>`;
  });
