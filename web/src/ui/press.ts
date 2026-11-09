// Press feedback for the landing's two big calls to action ("Počni", "Izaberi kulturu"). They are pressed once or twice per
// visit, so they get a full, satisfying answer before the page scrolls on (about 360 ms):
//   squash: the button squashes down under the finger, then springs back with a small stretch;
//   fill:   a blue disc grows from the press point and covers the button;
//   ring:   a cantaloupe outline of the button's own cut-corner shape leaves it and fades;
//   nudge:  the label slides a few pixels forward, the way the page is about to go.
// Web Animations API, transform and opacity only. Under prefers-reduced-motion the fill appears at once and nothing moves.
import { EASE_OUT, prefersReducedMotion } from "./dom";

/** When the page may start moving: the squash and rebound have played and the fill has covered the button (the scroll then
 *  carries the button away while the ring finishes). */
export const PRESS_LEAD_MS = 380;
const PRESS_MS = 360;
const CUT = 14; // the button's corner cut, same as clip-path in site.css

/**
 * Plays the press and resolves when the page may move on: PRESS_LEAD_MS after the squash has really started on screen
 * (Animation.ready), not after a wall-clock timer. On a busy frame (the landing's WebGL planet) a new animation waits for the next
 * committed frame, and a plain setTimeout let the scroll start before the squash was ever seen (2026-11-09). A second press while
 * one is playing resolves at once with false, so the caller does not scroll twice.
 */
export function pressGo(b: HTMLElement, ev?: MouseEvent): Promise<boolean> {
  if (b.classList.contains("pr")) return Promise.resolve(false); // a double click does not restart it
  const rm = prefersReducedMotion() || typeof b.animate !== "function";
  const r = b.getBoundingClientRect();
  const kb = !ev || ev.detail === 0; // keyboard Enter: from the centre
  const x = kb ? r.width / 2 : Math.min(r.width, Math.max(0, ev!.clientX - r.left));
  const y = kb ? r.height / 2 : Math.min(r.height, Math.max(0, ev!.clientY - r.top));
  const R = Math.hypot(Math.max(x, r.width - x), Math.max(y, r.height - y)) + 2;

  const disc = document.createElement("span");
  disc.className = "btn-fill";
  disc.setAttribute("aria-hidden", "true");
  disc.style.cssText = `left:${x - R}px;top:${y - R}px;width:${2 * R}px;height:${2 * R}px`;
  b.prepend(disc);
  b.classList.add("pr");

  const done: Animation[] = [];
  let squash: Animation | null = null;
  if (rm || typeof disc.animate !== "function") {
    disc.style.opacity = "1";
  } else {
    done.push(disc.animate([{ transform: "scale(.04)" }, { transform: "scale(1)" }], { duration: 320, easing: EASE_OUT, fill: "forwards" }));
    // squash fast (80 ms), then a small stretch past rest and settle: keyframe easings per segment
    squash = b.animate(
      [
        { transform: "scale(1,1)", easing: "cubic-bezier(.3,0,.2,1)" },
        { transform: "scale(1.05,.86)", offset: 0.22, easing: "cubic-bezier(.23,1,.32,1)" },
        { transform: "scale(.97,1.06)", offset: 0.58, easing: "cubic-bezier(.45,0,.55,1)" },
        { transform: "scale(1,1)" },
      ],
      { duration: PRESS_MS },
    );
    const lb = b.querySelector<HTMLElement>(".lb");
    lb?.animate(
      [
        { transform: "translateX(0)", easing: "cubic-bezier(.23,1,.32,1)" },
        { transform: "translateX(6px)", offset: 0.45, easing: "cubic-bezier(.45,0,.55,1)" },
        { transform: "translateX(0)" },
      ],
      { duration: PRESS_MS + 40, delay: 40 },
    );
    ring(r);
  }

  // the button is off screen by now; the fill fades back so it is melon again when the reader scrolls up
  setTimeout(() => {
    b.classList.remove("pr");
    const a = typeof disc.animate === "function" && !rm ? disc.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: "ease-out", fill: "forwards" }) : null;
    const clear = () => { done.forEach((d) => d.cancel()); disc.remove(); };
    if (a) a.onfinish = clear; else clear();
  }, 1400);

  // reduced motion: nothing moves, the fill is shown for a beat so the press still reads
  if (!squash) return new Promise((res) => setTimeout(() => res(true), 150));
  const started = squash.ready.then(() => undefined, () => undefined);
  return new Promise((res) => {
    let settled = false;
    const go = () => { if (!settled) { settled = true; res(true); } };
    void started.then(() => setTimeout(go, PRESS_LEAD_MS));
    setTimeout(go, PRESS_LEAD_MS + 600); // safety: never hold the page back for long if frames stall completely
  });
}

/** A cantaloupe outline in the button's shape grows about 14 px past its edges and fades. Lives in the page, not the button
 *  (the button clips its children), and scrolls with the page if the scroll starts while it plays. */
function ring(r: DOMRect): void {
  const w = r.width, h = r.height, pad = 2;
  const layer = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  layer.setAttribute("aria-hidden", "true");
  layer.setAttribute("width", String(w + pad * 2));
  layer.setAttribute("height", String(h + pad * 2));
  layer.setAttribute("viewBox", `${-pad} ${-pad} ${w + pad * 2} ${h + pad * 2}`);
  layer.style.cssText = `position:absolute;left:${r.left + scrollX - pad}px;top:${r.top + scrollY - pad}px;z-index:60;pointer-events:none;overflow:visible;opacity:0`;
  const pts = `0,0 ${w - CUT},0 ${w},${CUT} ${w},${h} ${CUT},${h} 0,${h - CUT}`;
  layer.innerHTML = `<polygon points="${pts}" fill="none" stroke="#FC734D" stroke-width="2.5" stroke-linejoin="miter" vector-effect="non-scaling-stroke"/>`;
  document.body.append(layer);
  const sx = (w + 28) / w, sy = (h + 28) / h;
  const a = layer.animate(
    [
      { transform: "scale(1,1)", opacity: 0.95 },
      { transform: `scale(${sx},${sy})`, opacity: 0 },
    ],
    { duration: 380, delay: 50, easing: EASE_OUT, fill: "backwards" },
  );
  a.onfinish = () => layer.remove();
  setTimeout(() => layer.remove(), 1000);
}
