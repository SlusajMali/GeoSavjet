import { initShell } from "../site/shell";
import { initGeo } from "../site/geo";
import "../site/poslovna/poslovna.css";
import { initPoslovnaTool } from "../site/poslovna/tool";

const shell = initShell({ active: "poslovna", locked: true, cue: false });
initGeo();
const root = document.getElementById("alat");
if (root) {
  initPoslovnaTool(root)
    .catch((e) => {
      root.textContent = e instanceof Error ? e.message : "Alat se nije učitao.";
    })
    .finally(() => {
      root.classList.add("in");
      shell.watch(document);
    });
}
