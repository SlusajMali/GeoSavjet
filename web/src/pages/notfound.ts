// 404: GEO is lost too, so it wanders. It drifts slowly around the screen along smooth, curving paths (a steered point that heads for
// random waypoints, with a gentle sideways weave), banks a little into the direction it travels, now and then stops to look around,
// and avoids resting over the heading and the paragraph: waypoints are never picked there, and when a path crosses the text it hurries.
// A pointer that comes close slows it almost to a stop, so it can be hovered and pressed; its eyes follow, it leans a little towards
// the pointer, and on hover it smiles (geo-buddy.ts "calm" mode, whose home point is the moving roam point). A fast pointer that runs
// into it still makes it dizzy. Pressing it hops it; pressing it three times in a row makes it burst: a quick shake, a few small parts
// fly off, and GEO shrinks and tumbles away behind the dim planet at the bottom right, behind the page text. After 15 to 20 s it flies
// back from behind the planet to its resting spot at the top right and asks, in a speech bubble, not to be treated like that again,
// then starts wandering again. On a phone it wanders slower and only in the upper part of the screen.
// Reduced motion: no roaming, no hops, no shake, no flight; GEO rests at the top right, fades out and back in, and the bubble still appears.
// Motion budget: one rAF loop that writes two transforms (geo-buddy's wrapper position, the bank wrapper's rotate), no layout reads per
// frame (text rectangles are measured on resize and scroll only), and it sleeps while the tab is hidden or GEO is gone.
import { createGeoBuddy } from "../site/geo-buddy";
import { pressGo } from "../ui/press";

// "Nazad na početnu": the same press as the landing's calls to action (ui/press.ts), then the page goes home
const homeBtn = document.querySelector<HTMLAnchorElement>(".nf-main a.btn[data-go]");
homeBtn?.addEventListener("click", (e) => {
  if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
  e.preventDefault();
  void pressGo(homeBtn, e).then((first) => { if (first) location.href = homeBtn.href; });
});

const small = () => innerWidth <= 700;
const size = () => (small() ? 76 : 120);
/** GEO's resting spot: where it starts, where it comes back to after the burst, and where it stays with reduced motion. */
const dock = () => ({ x: innerWidth - (small() ? 58 : Math.min(260, Math.max(84, innerWidth * 0.12 + 60))), y: innerHeight * (small() ? 0.14 : 0.24) });

const rm = matchMedia("(prefers-reduced-motion: reduce)");
const fine = matchMedia("(hover:hover) and (pointer:fine)");

/** The roam point GEO's spring follows: position, velocity, current waypoint, a pause, and two phases for the sideways weave. */
const d0 = dock();
const R = { x: d0.x, y: d0.y, vx: 0, vy: 0, wx: d0.x, wy: d0.y, pauseUntil: performance.now() + 1400, t: 0, p1: Math.random() * 6.28, p2: Math.random() * 6.28 };
let roamOn = !rm.matches;

const buddy = createGeoBuddy({ mode: "calm", sec: "sec-agri", size: size(), bumpSpeed: 900, home: () => [roamOn ? { x: R.x, y: R.y } : dock()] });
const planet = document.querySelector<HTMLElement>(".nf-planet");
// GEO goes before the planet in the DOM: when both sit on the same layer (GEO fallen), the planet paints over it
if (planet) planet.before(buddy.el);
else document.body.append(buddy.el);

const svg = buddy.svg;
// the bank wrapper sits between geo-buddy's positioned wrapper and the svg: its rotate is ours alone, so it never fights the
// position transform geo-buddy writes, the svg's own press scale (.geo:active), the CSS drift or the burst animations on the svg
const bank = document.createElement("div");
bank.className = "nf-bank";
bank.append(svg);
buddy.el.append(bank);
let bankDeg = 0;

// ---- where GEO may wander ----
type Box = { l: number; t: number; r: number; b: number };
let hard: Box[] = [], soft: Box[] = [];
// the home button is solid: GEO slides around it instead of crossing it, so it never hides the way out
let solid: Box[] = [];
let measured = false;
function measure() {
  measured = true;
  const pad = size() * 0.55;
  // the words' own extent, one box per text node, not the block's: a heading is as wide as the page, its words are not, and the
  // room beside them stays free for GEO
  const boxes = (el: Element | null): Box[] => {
    if (!el) return [];
    const out: Box[] = [];
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (!n.textContent?.trim()) continue;
      range.selectNodeContents(n);
      const r = range.getBoundingClientRect();
      if (r.width) out.push({ l: r.left - pad, t: r.top - pad, r: r.right + pad, b: r.bottom + pad });
    }
    return out;
  };
  // reading text and controls: GEO never rests there and hurries across; the big "-=404=-" is decoration, GEO may float over it
  hard = [...document.querySelectorAll(".nf-main h1, .nf-main .l, .nf-main .acts, .nf-main .btn")].flatMap(boxes);
  // GEO is about 0.69 of its width tall: half its width sideways, half its height (plus a little air) up and down
  solid = [...document.querySelectorAll(".nf-main .btn")].map((el) => {
    const r = el.getBoundingClientRect(), s = size();
    return { l: r.left - s * 0.55, t: r.top - s * 0.42, r: r.right + s * 0.55, b: r.bottom + s * 0.42 };
  }).filter((b) => b.r > b.l);
  // the "Pitaj GEO" launcher (in the band on desktop, bottom right on narrow screens) is a control too: its whole box
  const gx = document.querySelector(".gx-launch")?.getBoundingClientRect();
  if (gx?.width) hard.push({ l: gx.left - pad, t: gx.top - pad, r: gx.right + pad, b: gx.bottom + pad });
  soft = boxes(document.querySelector(".nf-main .k"));
  B = bounds();
}
const inside = (bs: Box[], x: number, y: number) => bs.some((b) => x > b.l && x < b.r && y > b.t && y < b.b);
function bounds(): Box {
  const s = size(), band = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--band-h")) || 64;
  const m = s * 0.6 + 8;
  const t = band + s * 0.5;
  // phone: the upper part only, above the heading and the paragraph (over the "-=404=-" is fine); desktop: the whole screen inside
  // the margins
  const textTop = hard.length ? Math.min(...hard.map((h) => h.t)) : Infinity;
  const b = small() ? Math.max(t + s * 0.6, Math.min(innerHeight * 0.6, textTop)) : innerHeight - s * 0.55;
  return { l: m, t, r: innerWidth - m, b };
}
let B = bounds();

function pickWaypoint() {
  const pref = Math.min(innerWidth, innerHeight) * 0.42;
  let best = { x: R.x, y: R.y }, bestScore = -Infinity;
  for (let i = 0; i < 28; i++) {
    const x = B.l + Math.random() * Math.max(1, B.r - B.l), y = B.t + Math.random() * Math.max(1, B.b - B.t);
    const d = Math.hypot(x - R.x, y - R.y);
    const score = (inside(hard, x, y) ? -1000 : 0) + (inside(soft, x, y) ? -4 : 0) - (Math.abs(d - pref) / pref) * 30 + Math.random() * 12;
    if (score > bestScore) { bestScore = score; best = { x, y }; }
  }
  R.wx = best.x; R.wy = best.y;
}

// pointer, for the slow-down near GEO (fine pointers only; on touch there is no hovering pointer to wait for)
let px = 0, py = 0, pin = false;
addEventListener("pointermove", (e) => {
  if (e.pointerType && e.pointerType !== "mouse" && e.pointerType !== "pen") return;
  px = e.clientX; py = e.clientY; pin = true;
}, { passive: true });
document.addEventListener("pointerout", (e) => { if (!e.relatedTarget) pin = false; }, { passive: true });

/** One step of the wander: steer the roam point towards its waypoint with a capped turn, so the path is a smooth curve. */
function stepRoam(dt: number, now: number) {
  const s = size();
  R.t += dt;
  let speed = small() ? 30 : 54; // px per second: an unhurried float, about 20 s to cross a laptop screen
  if (pin && fine.matches) {
    // near the pointer GEO all but stops (8% speed under it), so it can be hovered and pressed
    const d = Math.hypot(px - buddy.x, py - buddy.y), near = s * 0.7, far = s * 2.8;
    const f = Math.min(1, Math.max(0, (d - near) / (far - near)));
    speed *= 0.08 + 0.92 * f * f;
  }
  if (inside(hard, R.x, R.y)) speed *= 1.8; // crossing the text: do not linger
  let dvx = 0, dvy = 0;
  // the waypoint must be reachable: the resting spot can sit above the roam area on a narrow screen, and a resize can shrink the area
  R.wx = Math.min(B.r, Math.max(B.l, R.wx)); R.wy = Math.min(B.b, Math.max(B.t, R.wy));
  if (now >= R.pauseUntil) {
    let dx = R.wx - R.x, dy = R.wy - R.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 20) {
      pickWaypoint();
      // now and then a stop to look around before setting off again
      if (Math.random() < 0.45) R.pauseUntil = now + 900 + Math.random() * 1800;
      dx = R.wx - R.x; dy = R.wy - R.y;
    }
    const n = Math.hypot(dx, dy) || 1;
    // a slow sideways weave (two slow sines), so a straight leg still curves a little
    const a = 0.42 * Math.sin(R.t * 0.37 + R.p1) + 0.22 * Math.sin(R.t * 0.83 + R.p2);
    const ux = dx / n, uy = dy / n, c = Math.cos(a), sn = Math.sin(a);
    const v = speed * Math.min(1, n / 140); // arrive: ease into the waypoint
    dvx = (ux * c - uy * sn) * v; dvy = (ux * sn + uy * c) * v;
  }
  // steering: the velocity turns towards the wanted one at a capped acceleration, which is what rounds the corners
  let ax = dvx - R.vx, ay = dvy - R.vy;
  const am = Math.hypot(ax, ay), cap = (small() ? 24 : 36) * dt;
  if (am > cap) { ax *= cap / am; ay *= cap / am; }
  R.vx += ax; R.vy += ay;
  R.x += R.vx * dt; R.y += R.vy * dt;
  // stay inside the roam area (a resize can shrink it under GEO)
  if (R.x < B.l) { R.x = B.l; R.vx = Math.abs(R.vx) * 0.3; } else if (R.x > B.r) { R.x = B.r; R.vx = -Math.abs(R.vx) * 0.3; }
  if (R.y < B.t) { R.y = B.t; R.vy = Math.abs(R.vy) * 0.3; } else if (R.y > B.b) { R.y = B.b; R.vy = -Math.abs(R.vy) * 0.3; }
  // never over the home button: out through the nearest edge of its padded box, the velocity into it dropped, and a new waypoint
  for (const b of solid) {
    if (!(R.x > b.l && R.x < b.r && R.y > b.t && R.y < b.b)) continue;
    const dl = R.x - b.l, dr = b.r - R.x, dt2 = R.y - b.t, db = b.b - R.y, m = Math.min(dl, dr, dt2, db);
    if (m === dl) { R.x = b.l; R.vx = Math.min(0, R.vx); } else if (m === dr) { R.x = b.r; R.vx = Math.max(0, R.vx); }
    else if (m === dt2) { R.y = b.t; R.vy = Math.min(0, R.vy); } else { R.y = b.b; R.vy = Math.max(0, R.vy); }
    if (inside([b], R.wx, R.wy)) pickWaypoint();
  }
}

/** Bank into the travel direction: up to 9 degrees, eased so a turn reads as a lean, not a snap. */
function stepBank(dt: number) {
  const goal = roamOn && state === "idle" ? Math.max(-9, Math.min(9, (R.vx / (small() ? 30 : 54)) * 7)) : 0;
  bankDeg += (goal - bankDeg) * (1 - Math.exp(-dt * 2.6));
  if (Math.abs(goal - bankDeg) < 0.01 && goal === 0) bankDeg = 0;
  bank.style.transform = bankDeg ? `rotate(${bankDeg.toFixed(2)}deg)` : "";
}

// ---- the loop: runs while GEO roams, sleeps while it is gone, at rest with reduced motion, or the tab is hidden ----
let raf = 0, last = 0;
function tick(now: number) {
  raf = 0;
  if (document.hidden) { last = 0; return; }
  const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
  last = now;
  if (!measured) measure();
  const roaming = roamOn && state === "idle";
  if (roaming) stepRoam(dt, now);
  buddy.step(dt);
  buddy.render();
  stepBank(dt);
  if (roaming || buddy.busy() || bankDeg !== 0) raf = requestAnimationFrame(tick);
  else last = 0;
}
const loop = { wake: () => { if (!raf && !document.hidden) raf = requestAnimationFrame(tick); } };
addEventListener("pointermove", loop.wake, { passive: true });
addEventListener("resize", () => { B = bounds(); measured = false; loop.wake(); });
addEventListener("scroll", () => { measured = false; }, { passive: true });
document.addEventListener("visibilitychange", loop.wake);
void document.fonts?.ready.then(() => { measured = false; });
rm.addEventListener("change", () => {
  roamOn = !rm.matches;
  const h = dock();
  R.x = h.x; R.y = h.y; R.vx = R.vy = 0; R.wx = h.x; R.wy = h.y;
  loop.wake();
});
buddy.render();
loop.wake();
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
  // level the bank before the shake, so the burst starts from an upright GEO
  bankDeg = 0;
  bank.style.transform = "";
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
  // back to the resting spot; the wander starts again from there once the bubble is gone
  const h = dock();
  R.x = h.x; R.y = h.y; R.vx = R.vy = 0; R.wx = h.x; R.wy = h.y;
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
  const s = size(), h = { x: buddy.x, y: buddy.y };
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
    R.pauseUntil = performance.now() + 1200; // a short rest after the sulk, then off again
    loop.wake();
  }, 4200);
}
