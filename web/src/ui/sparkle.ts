// A small, quick burst when a crop is chosen: feedback that the pick registered, before the page moves on.
// Mixed shapes (4-point stars, a thin star, a diamond, a dot, a small ring), each flying on a gentle arc (thrown out,
// then a little gravity) with a slight turn. Web Animations API, transform and opacity only, no library.
// Skipped under prefers-reduced-motion.
import { EASE_OUT, prefersReducedMotion } from "./dom";

const COLOURS = ["#FC734D", "#0297DE", "#E8EEF3", "#FC734D", "#5BD18B", "#0297DE", "#FC734D"];
/** Shapes in a 10 x 10 box; `c` is the colour. */
const SHAPES: ((c: string) => string)[] = [
  (c) => `<path d="M5 0C5.5 3.3 6.7 4.5 10 5 6.7 5.5 5.5 6.7 5 10 4.5 6.7 3.3 5.5 0 5 3.3 4.5 4.5 3.3 5 0Z" fill="${c}"/>`,
  (c) => `<path d="M5 0L5.9 4.1 10 5 5.9 5.9 5 10 4.1 5.9 0 5 4.1 4.1Z" fill="${c}"/>`,
  (c) => `<path d="M5 1.2L8.4 5 5 8.8 1.6 5Z" fill="${c}"/>`,
  (c) => `<circle cx="5" cy="5" r="2.6" fill="${c}"/>`,
  (c) => `<circle cx="5" cy="5" r="3.1" fill="none" stroke="${c}" stroke-width="1.5"/>`,
];
export const SPARKLE_MS = 540;
/** Pixels the arc drops over the flight: the stars are thrown out, then fall a little. */
const DROP = 14;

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
  const n = 7; // still a hint that the pick registered (Vasilije, round 4), a little fuller than the first five
  const turn = Math.random() * Math.PI * 2;
  let html = "";
  for (let i = 0; i < n; i++) {
    // stars a bit bigger than the round shapes, so the mix reads as one burst
    const shape = i % SHAPES.length;
    const s = (shape < 2 ? 8 : 6) + Math.round(Math.random() * 4);
    html += `<svg viewBox="0 0 10 10" width="${s}" height="${s}" style="position:absolute;left:${-s / 2}px;top:${-s / 2}px;opacity:0;overflow:visible">${SHAPES[shape](COLOURS[i % COLOURS.length])}</svg>`;
  }
  layer.innerHTML = html;
  document.body.append(layer);

  layer.querySelectorAll("svg").forEach((el, i) => {
    const a = turn + (i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
    const d = 22 + Math.random() * 18;
    const x = Math.cos(a) * d, y = Math.sin(a) * d;
    const spin = (Math.random() < 0.5 ? -1 : 1) * (20 + Math.random() * 30); // a slight turn, not a spin
    const timing = { duration: SPARKLE_MS - (i % 3) * 40, delay: (i % 3) * 22, fill: "forwards" as const };
    // the arc: straight throw plus a parabola that drops DROP px by the end (vy is lowered so it still ends at y + DROP/2);
    // sampled into keyframes, and the whole flight decelerates (strong ease-out)
    const frames: Keyframe[] = [];
    for (let k = 0; k <= 6; k++) {
      const t = k / 6;
      const px = x * t;
      const py = (y - DROP / 2) * t + DROP * t * t;
      const sc = 0.45 + 0.55 * Math.sin(Math.min(1, t * 1.6) * Math.PI * 0.5) - 0.2 * t * t;
      frames.push({ transform: `translate(${px.toFixed(1)}px,${py.toFixed(1)}px) rotate(${(spin * t).toFixed(1)}deg) scale(${sc.toFixed(3)})` });
    }
    el.animate(frames, { ...timing, easing: EASE_OUT });
    el.animate([{ opacity: 0 }, { opacity: 0.9, offset: 0.1 }, { opacity: 0.8, offset: 0.55 }, { opacity: 0 }], { ...timing, easing: "linear" });
  });
  setTimeout(() => layer.remove(), SPARKLE_MS + 80);
  return 160;
}
