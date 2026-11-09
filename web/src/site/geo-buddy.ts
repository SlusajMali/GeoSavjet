// GEO as a free-flying buddy: a spring-driven body that follows the pointer with a little lag ("follow"), keeps its distance and drifts
// away from it ("shy", the landing's crop screen), or stays at home and only leans a little towards a nearby pointer ("calm", the 404).
// "side" (the landing's crop screen, 2026-11-09) has two resting spots, right and left: a pointer in the left half sends GEO to the
// right spot at full size, a pointer in the right half sends it to the left spot, slightly smaller; it glides across on a springy
// spring, and the switch has hysteresis (55 % / 45 %) so a pointer in the middle does not make it flip back and forth.
// In every mode the eyes look at the pointer, and a fast pointer that runs into GEO makes it dizzy for about 1.5 s (spiral eyes, a
// wobble, a push in the pointer's direction).
// No loop of its own: the page calls step() from the rAF loop it already has (planet.ts on the landing, runBuddy() on the 404).
// Pointer behaviour runs only on devices with a fine, hovering pointer; reduced motion keeps GEO still and the spirals static.
import { geoSvg } from "./geo";

export type BuddyMode = "follow" | "shy" | "calm" | "side";

export interface BuddyOptions {
  mode: BuddyMode;
  /** wing colour set, see geoSvg */
  sec?: string;
  /** visual width of the satellite in px (the hit radius scales with it) */
  size?: number;
  /** where GEO rests: "follow" and "calm" use the first point, "shy" picks the point farthest from the pointer */
  home: () => { x: number; y: number }[];
  /** pointer speed in px/s that counts as a bump (default 160; the calm 404 GEO wants a real swipe) */
  bumpSpeed?: number;
  /** "side" only: GEO's scale at the second (left) resting spot; default 0.82 */
  sideScale?: number;
}

export interface GeoBuddy {
  /** the decorative element (position:fixed by the page's CSS) holding the SVG */
  readonly el: HTMLElement;
  readonly svg: SVGSVGElement;
  /** current centre in viewport px, and a tilt in degrees */
  x: number;
  y: number;
  rot: number;
  /** current size factor (1 = full size); only "side" changes it, the page multiplies it into its own transform */
  readonly scale: number;
  /** true for about 1.5 s after a bump */
  readonly dizzy: boolean;
  /** advance the physics by dt seconds; `live` false freezes the pointer reaction (GEO not on screen yet) */
  step(dt: number, live?: boolean): void;
  /** jump to a place without velocity (used when the landing hands GEO over from the orbit) */
  place(x: number, y: number): void;
  /** write transform and eye direction to the element (the 404 uses this; the landing blends with the orbit first) */
  render(): void;
  /** aim the eyes and toggle the dizzy class; render() calls it */
  look(): void;
  /** true while something still moves (the 404 loop sleeps otherwise) */
  busy(): boolean;
  /** a nudge from a click: a small hop and a wobble, stronger with `power` (1 to 3) */
  poke(power: number): void;
  /** frozen: step() does nothing and busy() is false, so a page animation can own GEO for a while */
  freeze(on: boolean): void;
  dispose(): void;
}

const DIZZY_MS = 1500;
const COOLDOWN_MS = 500;

/** Spring step for one axis: semi-implicit Euler, stable for the small dt of a frame loop. Exported for tests. */
export function springStep(x: number, v: number, target: number, k: number, c: number, dt: number): [number, number] {
  const a = k * (target - x) - c * v;
  const nv = v + a * dt;
  return [x + nv * dt, nv];
}

/** Calm mode: home, plus a lean of at most `reach` px towards a pointer that is closer than `radius`. Exported for tests. */
export function calmTarget(h: { x: number; y: number }, px: number, py: number, reach: number, radius: number): { x: number; y: number } {
  const dx = px - h.x, dy = py - h.y, d = Math.hypot(dx, dy);
  if (d < 1 || d >= radius) return { x: h.x, y: h.y };
  const k = (1 - d / radius) * reach;
  return { x: h.x + (dx / d) * k, y: h.y + (dy / d) * k };
}

/** Side mode: which resting spot (0 = right, 1 = left) for a pointer at `frac` of the screen width, with hysteresis: it switches
 *  only past `hi` (to the left spot) or below `lo` (back to the right spot). Exported for tests. */
export function sideIndex(cur: number, frac: number, hi = 0.55, lo = 0.45): number {
  if (frac > hi) return 1;
  if (frac < lo) return 0;
  return cur;
}

/** Does a pointer moving at (vx, vy) px/s hit a body at distance d? Exported for tests. */
export function isBump(d: number, vx: number, vy: number, hitR: number, minSpeed = 160): boolean {
  return d < hitR && Math.hypot(vx, vy) > minSpeed;
}

export function createGeoBuddy(opts: BuddyOptions): GeoBuddy {
  const size = opts.size ?? 120;
  const el = document.createElement("div");
  el.className = "geo-buddy";
  el.setAttribute("aria-hidden", "true");
  el.innerHTML = geoSvg(opts.sec ?? "sec-agri").replace(' role="button" tabindex="0"', ' focusable="false"').replace(/<title>GEO<\/title>/, "");
  const svg = el.querySelector("svg") as SVGSVGElement;
  svg.setAttribute("data-buddy", "");

  const fine = matchMedia("(hover:hover) and (pointer:fine)");
  const rm = matchMedia("(prefers-reduced-motion: reduce)");
  const interactive = () => fine.matches && !rm.matches;

  // pointer, with a smoothed velocity
  let px = 0, py = 0, pvx = 0, pvy = 0, pt = 0, pin = false;
  const onMove = (e: PointerEvent) => {
    if (e.pointerType && e.pointerType !== "mouse" && e.pointerType !== "pen") return;
    const now = e.timeStamp || performance.now();
    if (pin && pt) {
      const dt = Math.max(0.004, (now - pt) / 1000);
      pvx = pvx * 0.5 + ((e.clientX - px) / dt) * 0.5;
      pvy = pvy * 0.5 + ((e.clientY - py) / dt) * 0.5;
    }
    px = e.clientX; py = e.clientY; pt = now; pin = true;
  };
  const onOut = (e: PointerEvent) => { if (!e.relatedTarget) { pin = false; pvx = pvy = 0; } };
  addEventListener("pointermove", onMove, { passive: true });
  document.addEventListener("pointerout", onOut, { passive: true });

  const h0 = opts.home()[0] ?? { x: innerWidth / 2, y: innerHeight / 2 };
  let x = h0.x, y = h0.y, vx = 0, vy = 0, rot = 0, wob = 0;
  let dizzyUntil = 0, coolUntil = 0, homeIdx = 0, t = 0;
  let lx = 0, ly = 0, wasDizzy = false, tx = x, ty = y, frozen = false;
  let s = 1, vs = 0, swapping = false; // size factor and its speed ("side" only), a reduced-motion fade in progress
  const hitR = size * 0.42; // body plus the inner half of the wings
  const sideScale = opts.sideScale ?? 0.82;
  /** the size that belongs to the resting spot GEO is heading for */
  const scaleGoal = (n: number) => (opts.mode === "side" && n > 1 && homeIdx === 1 ? sideScale : 1);

  /** reduced motion, "side": no glide; GEO fades out where it is, swaps spot and size, and fades back in */
  function fadeSwap(n: number) {
    if (swapping) return;
    swapping = true;
    const out = typeof el.animate === "function" ? el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, easing: "ease-out", fill: "forwards" }) : null;
    const swap = () => {
      homeIdx = n;
      swapping = false;
      out?.cancel();
      if (typeof el.animate === "function") el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: "ease-out" });
    };
    if (out) out.finished.then(swap, swap); else swap();
  }

  function target(): { x: number; y: number } {
    const homes = opts.home();
    if (!homes.length) return { x, y };
    if (!pin || !interactive()) return homes[Math.min(homeIdx, homes.length - 1)] ?? homes[0];
    if (opts.mode === "side") {
      // the pointer's half of the screen picks the spot on the other side; then only a small lean away from a pointer that comes
      // close (at most about 25 px), so GEO stays in its free strip beside the heading and never drifts over the tiles
      if (homes.length > 1) homeIdx = sideIndex(homeIdx, px / Math.max(1, innerWidth));
      const h = homes[Math.min(homeIdx, homes.length - 1)];
      const dx = h.x - px, dy = h.y - py, d = Math.hypot(dx, dy) || 1, R = size * 1.4;
      const push = d < R ? (R - d) * 0.12 : 0;
      return { x: h.x + (dx / d) * push, y: h.y + (dy / d) * push };
    }
    if (opts.mode === "calm") return calmTarget(homes[0], px, py, size * 0.14, size * 2.6);
    if (opts.mode === "follow") {
      // trail the pointer at a fixed distance, on the side GEO already is (so it never sits under the cursor)
      let dx = x - px, dy = y - py;
      const d = Math.hypot(dx, dy);
      if (d < 1) { dx = 1; dy = 0; } else { dx /= d; dy /= d; }
      const gap = size * 0.95;
      return { x: px + dx * gap, y: py + dy * gap };
    }
    // shy: the resting spot farthest from the pointer, with hysteresis so it does not flip back and forth
    let best = homeIdx, bestD = -1;
    homes.forEach((h, i) => { const d = Math.hypot(h.x - px, h.y - py); if (d > bestD) { bestD = d; best = i; } });
    const cur = homes[Math.min(homeIdx, homes.length - 1)];
    if (best !== homeIdx && Math.hypot(cur.x - px, cur.y - py) < Math.min(innerWidth, innerHeight) * 0.38) homeIdx = best;
    const h = homes[Math.min(homeIdx, homes.length - 1)];
    // and lean away from a pointer that comes close, slowly
    const dx = x - px, dy = y - py, d = Math.hypot(dx, dy) || 1, R = 240;
    const push = d < R ? (R - d) * 0.7 : 0;
    return { x: h.x + (dx / d) * push, y: h.y + (dy / d) * push };
  }

  const buddy: GeoBuddy = {
    el, svg,
    get x() { return x; }, set x(v) { x = v; },
    get y() { return y; }, set y(v) { y = v; },
    get rot() { return rot; }, set rot(v) { rot = v; },
    get scale() { return s; },
    get dizzy() { return performance.now() < dizzyUntil; },
    place(nx, ny) { x = nx; y = ny; vx = vy = 0; },
    step(dt, live = true) {
      if (frozen) return;
      dt = Math.min(dt, 0.05);
      t += dt;
      const now = performance.now();
      if (rm.matches) {
        // reduced motion: no flight, GEO sits at its home spot ("side" still swaps spots, with a fade instead of a glide)
        const homes = opts.home();
        if (opts.mode === "side" && homes.length > 1 && pin && fine.matches) {
          const n = sideIndex(homeIdx, px / Math.max(1, innerWidth));
          if (n !== homeIdx) fadeSwap(n);
        }
        const h = homes[Math.min(homeIdx, homes.length - 1)];
        if (h) { x = h.x; y = h.y; }
        vx = vy = 0; rot = 0; tx = x; ty = y;
        s = scaleGoal(homes.length); vs = 0;
        return;
      }
      // a pointer that has stopped has no speed (the last move event would otherwise keep its velocity)
      if (now - pt > 110) { pvx = 0; pvy = 0; }
      const tg = target();
      tx = tg.x; ty = tg.y;
      // follow: a lively spring with some lag; shy: a slow, heavily damped drift; calm: a soft spring that settles without overshoot;
      // side: a quick glide across with one small overshoot (stiffness 30, damping ratio 0.66), so the move reads as springy
      const k = opts.mode === "follow" ? 24 : opts.mode === "calm" ? 14 : opts.mode === "side" ? 30 : 7;
      const c = 2 * Math.sqrt(k) * (opts.mode === "follow" ? 0.62 : opts.mode === "calm" ? 0.8 : opts.mode === "side" ? 0.66 : 0.95);
      [x, vx] = springStep(x, vx, tg.x, k, c, dt);
      [y, vy] = springStep(y, vy, tg.y, k, c, dt);
      [s, vs] = springStep(s, vs, scaleGoal(opts.home().length), k, c, dt);

      if (live && pin && interactive() && now > coolUntil) {
        const d = Math.hypot(px - x, py - y);
        if (isBump(d, pvx, pvy, hitR, opts.bumpSpeed)) {
          dizzyUntil = now + DIZZY_MS; coolUntil = dizzyUntil + COOLDOWN_MS;
          // the push carries the pointer's direction, capped so GEO never leaves the screen in one go
          const s = Math.min(1, 900 / (Math.hypot(pvx, pvy) || 1)) * 0.75;
          vx += pvx * s; vy += pvy * s;
          wob = 1;
        }
      }
      // keep GEO on screen
      const m = size * 0.45;
      if (x < m) { x = m; vx = Math.abs(vx) * 0.4; } else if (x > innerWidth - m) { x = innerWidth - m; vx = -Math.abs(vx) * 0.4; }
      if (y < m) { y = m; vy = Math.abs(vy) * 0.4; } else if (y > innerHeight - m) { y = innerHeight - m; vy = -Math.abs(vy) * 0.4; }

      // tilt into the motion, plus a decaying wobble after a bump
      const lean = Math.max(-14, Math.min(14, vx * 0.018));
      wob = Math.max(0, wob - dt / (DIZZY_MS / 1000));
      rot = lean + Math.sin(t * 13) * 12 * wob * wob;
    },
    look() {
      if (frozen) return; // a page animation owns the face while frozen
      // eyes: the same small offsets geo.ts uses (at most 7 px across, 5 px down in SVG units), from known positions, no layout read
      let nx = 0, ny = 0;
      if (pin && fine.matches) {
        const dx = px - x, dy = py - y, d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / 300);
        nx = (dx / d) * 7 * k; ny = (dy / d) * 5 * k;
      }
      if (Math.abs(nx - lx) > 0.15 || Math.abs(ny - ly) > 0.15) {
        lx = nx; ly = ny;
        svg.style.setProperty("--lx", nx.toFixed(1));
        svg.style.setProperty("--ly", ny.toFixed(1));
      }
      const dz = buddy.dizzy;
      if (dz !== wasDizzy) { wasDizzy = dz; svg.classList.toggle("is-dizzy", dz); }
    },
    render() {
      el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%) rotate(${rot.toFixed(2)}deg)`;
      buddy.look();
    },
    poke(power) {
      if (frozen || rm.matches) return;
      const p = Math.max(1, Math.min(3, power));
      vy -= 150 * p;
      vx += (Math.random() < 0.5 ? -1 : 1) * 60 * p;
      wob = Math.min(1, 0.35 * p);
    },
    freeze(on) {
      frozen = on;
      if (!on) { vx = vy = 0; wob = 0; }
    },
    busy() {
      if (frozen) return false;
      const moving = pin && performance.now() - pt < 150;
      return moving || Math.hypot(tx - x, ty - y) > 0.5 || Math.hypot(vx, vy) > 2 || Math.abs(vs) > 0.01 || wob > 0 || buddy.dizzy;
    },
    dispose() {
      removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerout", onOut);
      el.remove();
    },
  };
  return buddy;
}

/** Drives a buddy with its own rAF loop (pages without another loop, such as the 404). Sleeps while nothing moves and while the tab is hidden.
 *  Returns `wake` (call it after poke() or freeze(false)) and `stop`. */
export function runBuddy(b: GeoBuddy): { wake: () => void; stop: () => void } {
  let raf = 0, last = 0, dead = false;
  const tick = (now: number) => {
    raf = 0;
    if (dead || document.hidden) return;
    const dt = last ? (now - last) / 1000 : 1 / 60;
    last = now;
    b.step(dt);
    b.render();
    if (b.busy()) raf = requestAnimationFrame(tick);
    else last = 0;
  };
  const wake = () => { if (!raf && !dead && !document.hidden) raf = requestAnimationFrame(tick); };
  addEventListener("pointermove", wake, { passive: true });
  addEventListener("resize", wake);
  document.addEventListener("visibilitychange", wake);
  b.render();
  wake();
  return {
    wake,
    stop: () => {
      dead = true;
      cancelAnimationFrame(raf);
      removeEventListener("pointermove", wake);
      removeEventListener("resize", wake);
      document.removeEventListener("visibilitychange", wake);
    },
  };
}
