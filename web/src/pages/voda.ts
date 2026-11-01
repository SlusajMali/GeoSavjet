// Monitoring kvaliteta vode: ink-in-water hero, then a map tool, then the plain explanation.
import { initShell } from "../site/shell";
import "../site/voda/voda.css";
import { startFluid } from "../site/voda/fluid";
import { initTool } from "../site/voda/tool";

const shell = initShell({ active: "voda", locked: true, starfield: false });
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

// hero: the heading appears word by word, then the lead, then the actions
function words(el: HTMLElement, start: number, step: number) {
  let n = 0;
  const walk = (node: Node) => {
    [...node.childNodes].forEach((c) => {
      if (c.nodeType === Node.TEXT_NODE) {
        const frag = document.createDocumentFragment();
        (c.textContent ?? "").split(/(\s+)/).forEach((part) => {
          if (!part) return;
          if (/^\s+$/.test(part)) { frag.append(" "); return; }
          const w = document.createElement("span");
          w.className = "w";
          w.textContent = part;
          w.style.transitionDelay = `${start + n++ * step}ms`;
          frag.append(w);
        });
        c.replaceWith(frag);
      } else walk(c);
    });
  };
  walk(el);
  return n;
}
const hero = document.querySelector<HTMLElement>("#hero")!;
const h1 = hero.querySelector<HTMLElement>("h1")!;
const lead = hero.querySelector<HTMLElement>(".lead")!;
const nh = words(h1, 350, 85);
words(lead, 350 + nh * 85 + 150, 22);
hero.querySelectorAll<HTMLElement>(".rise").forEach((e, i) => (e.style.transitionDelay = `${350 + nh * 85 + 700 + i * 120}ms`));
requestAnimationFrame(() => requestAnimationFrame(() => hero.classList.add("go")));

const canvas = document.querySelector<HTMLCanvasElement>("#ink")!;
let fluid = null as ReturnType<typeof startFluid>;
try {
  fluid = startFluid(canvas, hero);
} catch {
  fluid = null;
}
if (!fluid) hero.classList.add("no-gl");
if (reduced) hero.classList.add("go");

void initTool(shell);
addEventListener("pagehide", () => fluid?.destroy());
