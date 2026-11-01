import "../site/solarni/solarni.css";
import { initShell } from "../site/shell";
import { splitLetters } from "../site/solarni/letters";
import { loadSolarData } from "../site/solarni/data";
import { initSolarTool } from "../site/solarni/ui";

// headings first, so the shell's reveal observer finds them already split
document.querySelectorAll<HTMLElement>("#h-hero, #h-tool, #h-proof").forEach((h) => splitLetters(h));
const shell = initShell({ active: "solarni", locked: true, cue: true });

// scroll-driven hero: the text and the sun chart drift up and fade as the page leaves the first screen (transform and opacity only)
const heroTxt = document.querySelector<HTMLElement>(".hero-txt");
const heroChart = document.getElementById("sunpath");
if (heroTxt && heroChart && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
  let queued = false;
  const update = () => {
    queued = false;
    const t = Math.min(1, Math.max(0, scrollY / (innerHeight * 0.7)));
    heroTxt.style.transform = `translate3d(0,${(-t * 48).toFixed(1)}px,0)`;
    heroTxt.style.opacity = String(1 - t * 0.9);
    heroChart.style.transform = `translate3d(0,${(-t * 24).toFixed(1)}px,0)`;
    heroChart.style.opacity = String(1 - t * 0.7);
  };
  addEventListener("scroll", () => { if (!queued) { queued = true; requestAnimationFrame(update); } }, { passive: true });
}

loadSolarData()
  .then((data) => initSolarTool(data, shell))
  .catch((err) => {
    console.error(err);
    const c = document.getElementById("controls");
    if (c) c.innerHTML = `<h3>Podaci se nisu učitali</h3><p class="note">Osvježite stranicu. Ako se ponovi, provjerite vezu s internetom.</p>`;
  });
