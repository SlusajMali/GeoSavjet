import "../site/solarni/solarni.css";
import { initShell } from "../site/shell";
import { splitLetters } from "../site/solarni/letters";
import { loadSolarData } from "../site/solarni/data";
import { initSolarTool } from "../site/solarni/ui";
import { mountComposition } from "../site/solarni/layout";

// headings first, so the shell's reveal observer finds them already split
document.querySelectorAll<HTMLElement>("#h-hero, #h-tool, #h-proof").forEach((h) => splitLetters(h));
const shell = initShell({ active: "solarni", locked: true, cue: false });
const comp = document.querySelector<HTMLElement>(".comp");
if (comp) mountComposition(comp);
requestAnimationFrame(() => comp?.classList.add("go"));

loadSolarData()
  .then((data) => initSolarTool(data, shell))
  .catch((err) => {
    console.error(err);
    const c = document.getElementById("controls");
    if (c) c.innerHTML = `<h3>Podaci se nisu učitali</h3><p class="note">Osvježite stranicu. Ako se ponovi, provjerite vezu s internetom.</p>`;
  });
