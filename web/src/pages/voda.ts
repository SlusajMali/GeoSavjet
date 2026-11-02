// Monitoring kvaliteta vode: one stage under the shared band (title and filters, map, status and chart, list), explanation below.
// The ink-in-water simulation lives only inside the title panel as a live backdrop and sleeps when it is off screen.
import { initShell } from "../site/shell";
import "../site/voda/voda.css";
import { startFluid } from "../site/voda/fluid";
import { initTool } from "../site/voda/tool";

const shell = initShell({ active: "voda", locked: true });

const canvas = document.querySelector<HTMLCanvasElement>("#ink")!;
const panel = document.querySelector<HTMLElement>(".stage")!;
let fluid: ReturnType<typeof startFluid> = null;
try {
  fluid = startFluid(canvas, panel);
} catch {
  fluid = null;
}
if (!fluid) document.body.classList.add("no-gl");

void initTool(shell, (x, y, k) => fluid?.pulse(x, y, k));
addEventListener("pagehide", () => fluid?.destroy());
