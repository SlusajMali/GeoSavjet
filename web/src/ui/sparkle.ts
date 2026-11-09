// A small, quiet burst of 4-point stars when a crop is chosen: feedback that the pick registered, before the page moves on.
// Web Animations API, transform and opacity only, no library. Skipped under prefers-reduced-motion.
import { EASE_OUT, prefersReducedMotion } from "./dom";

const COLOURS = ["#FC734D", "#0297DE", "#E8EEF3", "#FC734D", "#0297DE", "#5BD18B"];
const STAR = "M5 0C5.5 3.3 6.7 4.5 10 5 6.7 5.5 5.5 6.7 5 10 4.5 6.7 3.3 5.5 0 5 3.3 4.5 4.5 3.3 5 0Z";
export const SPARKLE_MS = 500;

/**
 * Burst from the click point (or the tile centre for keyboard picks). The layer lives in the document, not in the tile,
 * so the stars are not clipped and scroll away with the page if the page moves on during the burst.
 * Returns how long to wait before starting the next transition (0 when nothing plays).
 */
export function sparkle(tile: HTMLElement, ev?: MouseEvent): number {
  if (prefersReducedMotion() || typeof tile.animate !== "function") return 0;
  const r = tile.getBoundingClientRect();
  const fromPointer = ev && ev.detail > 0 && (ev.clientX || ev.clientY);
  const cx = (fromPointer ? ev!.clientX : r.left + r.width / 2) + scrollX;
  const cy = (fromPointer ? ev!.clientY : r.top + r.height / 2) + scrollY;

  const layer = document.createElement("div");
  layer.setAttribute("aria-hidden", "true");
  layer.style.cssText = `position:absolute;left:${cx}px;top:${cy}px;width:0;height:0;z-index:60;pointer-events:none`;
  const n = 5; // few and tiny on purpose (Vasilije, round 4): a hint that the pick registered, nothing more
  const turn = Math.random() * Math.PI * 2;
  let html = "";
  for (let i = 0; i < n; i++) {
    const s = 4 + Math.round(Math.random() * 3);
    html += `<svg viewBox="0 0 10 10" width="${s}" height="${s}" style="position:absolute;left:${-s / 2}px;top:${-s / 2}px;opacity:0"><path d="${STAR}" fill="${COLOURS[i % COLOURS.length]}"/></svg>`;
  }
  layer.innerHTML = html;
  document.body.append(layer);

  layer.querySelectorAll("svg").forEach((el, i) => {
    const a = turn + (i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
    const d = 16 + Math.random() * 14;
    const x = Math.cos(a) * d, y = Math.sin(a) * d;
    const spin = (Math.random() < 0.5 ? -1 : 1) * (40 + Math.random() * 50);
    const timing = { duration: SPARKLE_MS - (i % 3) * 40, delay: (i % 3) * 20, fill: "forwards" as const };
    // the flight decelerates (strong ease-out); the fade is linear and holds a soft 0.7 opacity through the middle, so the stars are seen
    el.animate(
      [
        { transform: "translate(0,0) scale(.4) rotate(0deg)" },
        { transform: `translate(${x}px,${y}px) scale(.85) rotate(${spin}deg)` },
      ],
      { ...timing, easing: EASE_OUT },
    );
    el.animate([{ opacity: 0 }, { opacity: 0.7, offset: 0.12 }, { opacity: 0.7, offset: 0.5 }, { opacity: 0 }], { ...timing, easing: "linear" });
  });
  setTimeout(() => layer.remove(), SPARKLE_MS + 80);
  return 160;
}
