// 404: GEO is lost too. It rests at the top right and stays calm when the pointer comes close: its eyes follow, it leans a little
// towards the pointer, and on hover it smiles (geo-buddy.ts "calm" mode). A fast pointer that runs into it still makes it dizzy.
// Pressing it hops it; pressing it three times in a row makes it burst: a quick shake, a few small parts fly off, and GEO shrinks
// and tumbles away behind the dim planet at the bottom right, behind the page text. After 15 to 20 s it flies back from behind the
// planet and asks, in a speech bubble, not to be treated like that again.
// Reduced motion: no hops, no shake, no flight; GEO fades out and back in, and the bubble still appears.
import { createGeoBuddy, runBuddy } from "../site/geo-buddy";

const small = () => innerWidth <= 700;
const size = () => (small() ? 76 : 120);
const home = () => ({ x: innerWidth - (small() ? 58 : Math.min(260, Math.max(84, innerWidth * 0.12 + 60))), y: innerHeight * (small() ? 0.14 : 0.24) });

const buddy = createGeoBuddy({ mode: "calm", sec: "sec-agri", size: size(), bumpSpeed: 900, home: () => [home()] });
const planet = document.querySelector<HTMLElement>(".nf-planet");
// GEO goes before the planet in the DOM: when both sit on the same layer (GEO fallen), the planet paints over it
if (planet) planet.before(buddy.el);
else document.body.append(buddy.el);
const loop = runBuddy(buddy);

const rm = matchMedia("(prefers-reduced-motion: reduce)");
const svg = buddy.svg;
const EASE_OUT = "cubic-bezier(.23,1,.32,1)";
const EASE_IN_OUT = "cubic-bezier(.77,0,.175,1)";
const HITS = 3, HIT_GAP_MS = 1400;

let state: "idle" | "busy" = "idle";
let hits = 0, lastHit = 0;

svg.addEventListener("pointerdown", (e) => {
  if (e.button !== 0 || state !== "idle") return;
  const now = performance.now();
  hits = now - lastHit > HIT_GAP_MS ? 1 : hits + 1;
  lastHit = now;
  if (hits >= HITS) { hits = 0; void burst(); return; }
  buddy.poke(hits);
  if (hits === 2) flash("is-error", 650); // second press: wavy mouth, dish knocked askew
  loop.wake();
});

function flash(cls: string, ms: number) {
  svg.classList.add(cls);
  setTimeout(() => svg.classList.remove(cls), ms);
}

/** Where GEO hides: just under the planet's upper edge, a little left of its middle (viewport px). */
function hidePoints(): { above: { x: number; y: number }; behind: { x: number; y: number } } {
  const r = planet?.getBoundingClientRect();
  if (!r || !r.width) {
    const p = { x: innerWidth * 0.8, y: innerHeight + size() };
    return { above: { x: p.x, y: innerHeight * 0.7 }, behind: p };
  }
  const x = r.left + r.width * 0.42;
  return { above: { x, y: r.top - r.width * 0.06 }, behind: { x, y: r.top + r.width * 0.3 } };
}

const wait = (a: Animation) => a.finished.catch(() => undefined);

async function burst() {
  state = "busy";
  buddy.freeze(true);
  buddy.rot = 0;
  buddy.render();
  svg.classList.add("is-dizzy");

  if (rm.matches) {
    await wait(svg.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, easing: "ease-out", fill: "forwards" }));
  } else {
    // shake: short, getting a little bigger, ending slightly swollen just before the burst
    await wait(svg.animate([
      { transform: "none" },
      { transform: "translate(-5px,2px) rotate(-7deg)" },
      { transform: "translate(6px,-2px) rotate(8deg)" },
      { transform: "translate(-7px,-1px) rotate(-10deg)" },
      { transform: "translate(6px,2px) rotate(9deg)" },
      { transform: "translate(-3px,0) rotate(-4deg) scale(1.06)" },
      { transform: "scale(1.08)" },
    ], { duration: 440, easing: "linear" }));
    sparks(buddy.x, buddy.y);
    // fall: a small recoil up, then a tumbling arc that shrinks into the distance and sinks behind the planet, behind the page text
    buddy.el.classList.add("is-fallen");
    const { above, behind } = hidePoints();
    const ax = above.x - buddy.x, ay = above.y - buddy.y, bx = behind.x - buddy.x, by = behind.y - buddy.y;
    await wait(svg.animate([
      { transform: "translate(0,0) rotate(0) scale(1.08)", easing: EASE_OUT },
      { transform: `translate(${(ax * 0.06).toFixed(1)}px,-30px) rotate(-50deg) scale(.82)`, offset: 0.16, easing: EASE_IN_OUT },
      { transform: `translate(${ax.toFixed(1)}px,${ay.toFixed(1)}px) rotate(-320deg) scale(.3)`, offset: 0.74, easing: EASE_IN_OUT },
      { transform: `translate(${bx.toFixed(1)}px,${by.toFixed(1)}px) rotate(-400deg) scale(.24)` },
    ], { duration: 1600, fill: "forwards" }));
  }
  buddy.el.style.visibility = "hidden";
  svg.getAnimations().forEach((a) => { if (a instanceof CSSAnimation || a instanceof CSSTransition) return; a.cancel(); });
  setTimeout(comeBack, 15000 + Math.random() * 5000);
}

/** A few small parts in GEO's own colours fly off and fade (decoration, removed when done). */
function sparks(x: number, y: number) {
  const cs = getComputedStyle(svg);
  const colours = ["--wing", "--body", "--navy", "--dish", "--wing-hi"].map((v) => cs.getPropertyValue(v).trim() || "#80B6E4");
  const n = 9, s = size();
  for (let i = 0; i < n; i++) {
    const b = document.createElement("i");
    b.className = "nf-bit";
    b.setAttribute("aria-hidden", "true");
    const w = 4 + Math.round(Math.random() * 6);
    b.style.cssText = `width:${w}px;height:${Math.max(3, w - 2)}px;background:${colours[i % colours.length]}`;
    document.body.append(b);
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.5;
    const d = s * (0.55 + Math.random() * 0.6);
    const ex = x + Math.cos(a) * d, ey = y + Math.sin(a) * d + s * 0.25;
    const spin = (Math.random() < 0.5 ? -1 : 1) * (180 + Math.random() * 260);
    b.animate([
      { transform: `translate(${x}px,${y}px) rotate(0) scale(1)`, opacity: 1 },
      { transform: `translate(${ex.toFixed(1)}px,${ey.toFixed(1)}px) rotate(${spin.toFixed(0)}deg) scale(.7)`, opacity: 0 },
    ], { duration: 560 + Math.random() * 240, easing: EASE_OUT, fill: "forwards" }).finished.then(() => b.remove(), () => b.remove());
  }
}

async function comeBack() {
  const h = home();
  buddy.place(h.x, h.y);
  buddy.rot = 0;
  buddy.render();
  svg.classList.remove("is-dizzy");
  buddy.el.style.visibility = "";
  if (rm.matches) {
    await wait(svg.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: "ease-out" }));
  } else {
    // rises from behind the planet (still behind the text), then sweeps home and grows back to full size
    const { above, behind } = hidePoints();
    await wait(svg.animate([
      { transform: `translate(${(behind.x - h.x).toFixed(1)}px,${(behind.y - h.y).toFixed(1)}px) rotate(14deg) scale(.24)`, easing: EASE_OUT },
      { transform: `translate(${(above.x - h.x).toFixed(1)}px,${(above.y - h.y - size() * 0.3).toFixed(1)}px) rotate(-6deg) scale(.36)`, offset: 0.3, easing: EASE_OUT },
      { transform: "none" },
    ], { duration: 1300 }));
  }
  buddy.el.classList.remove("is-fallen");
  buddy.freeze(false);
  loop.wake();
  say("Molim te, nemoj me više maltretirati.");
}

/** Speech bubble above GEO (below it when the header band is in the way) for about four seconds; GEO sulks (flat mouth, dish down). */
function say(text: string) {
  const s = size(), h = home();
  const el = document.createElement("p");
  el.className = "nf-say";
  el.setAttribute("aria-hidden", "true");
  el.textContent = text;
  // the tail sits 24 px in from the bubble's right edge: put that point over GEO's middle
  const right = Math.max(8, Math.round(innerWidth - h.x - 24));
  el.style.right = `${right}px`;
  el.style.maxWidth = `${Math.max(150, Math.min(340, innerWidth - right - 16))}px`;
  document.body.append(el);
  const band = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--band-h")) || 64;
  const top = h.y - s * 0.36 - el.offsetHeight - 10;
  if (top >= band + 8) el.style.top = `${Math.round(top)}px`;
  else { el.classList.add("below"); el.style.top = `${Math.round(h.y + s * 0.36 + 10)}px`; }
  svg.classList.add("is-refusing");
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add("on")));
  setTimeout(() => {
    el.classList.remove("on");
    svg.classList.remove("is-refusing");
    setTimeout(() => el.remove(), 250);
    state = "idle";
  }, 4200);
}
