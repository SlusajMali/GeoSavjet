import { initShell } from "../site/shell";
import "../site/poslovna/poslovna.css";
import { initPoslovnaTool } from "../site/poslovna/tool";

const shell = initShell({ active: "poslovna", locked: true, cue: false });
document.querySelector(".pl-hero")?.classList.add("in");
const root = document.getElementById("pl-tool");
if (root) {
  initPoslovnaTool(root)
    .catch((e) => {
      root.textContent = e instanceof Error ? e.message : "Alat se nije učitao.";
    })
    .finally(() => shell.watch(document));
}
