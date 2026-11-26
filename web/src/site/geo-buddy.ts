// GEO as a free-flying buddy: a spring-driven body that follows the pointer with a little lag ("follow"), keeps its distance and drifts
// away from it ("shy", the landing's crop screen), or stays at home and only leans a little towards a nearby pointer ("calm", the 404).
// "side" (the landing's crop screen, 2026-11-09) has two resting spots, right and left: a pointer in the left half sends GEO to the
// right spot at full size, a pointer in the right half sends it to the left spot, slightly smaller; it glides across on a springy
// spring, and the switch has hysteresis (55 % / 45 %) so a pointer in the middle does not make it flip back and forth.
// In every mode the eyes look at the pointer, and a fast pointer that runs into GEO makes it dizzy for about 1.5 s (spiral eyes, a
// wobble, a push in the pointer's direction).
// "comic" (the landing, 2026-11-10) turns that bump into a small readable gag: a clear knock-back with a slow drift home, a jelly
// squash on impact, a longer wobble, three little stars circling the head while the spiral eyes show, and a long cooldown so it does
// not fire again and again. Off by default, so the 404 keeps its own calmer bump.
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
  /** "side" only: damping ratio of the glide between spots, default SIDE_SPRING.zeta (0.7, one small overshoot); 1 settles without any */
  zeta?: number;
  /** "side" only: stiffness of the glide, default SIDE_SPRING.k; with zeta 1, 26 crosses the screen in about 0.9 s */
  stiffness?: number;
  /** the bigger bump gag (knock-back, squash, stars, long cooldown); default false */
  comic?: boolean;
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
  /** squash factors from a comic bump (1, 1 at rest); the page multiplies them into its own scale() */
  readonly sx: number;
  readonly sy: number;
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
/** comic: quiet time after the dizzy spell ends before another bump can fire (so at most one gag every ~3.7 s) */
const COMIC_COOLDOWN_MS = 2200;
/** comic: one lap of the stars around the head */
const STAR_LAP_MS = 900;

/** "side" glide: stiffness 12 and damping ratio 0.7 behind a 80 ms low-pass on the goal. A 500 px switch arrives in about 0.9 s,
 *  overshoots once by about 4 %, and is still by about 1.2 s; peak speed is near 770 px/s (the round-4 spring, 30 / 0.66, ran at
 *  1300 px/s and felt rushed). Exported for tests. */
export const SIDE_SPRING = { k: 12, zeta: 0.7, tau: 0.08 };

/** comic knock-back speed in px/s for a pointer moving at `speed`: never so weak it does not read, never so strong GEO flies off. */
export function knockSpeed(speed: number): number {
  return Math.min(640, Math.max(420, speed * 0.5));
}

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
  let gx = x, gy = y; // "side": the low-passed goal the spring chases, so a switch starts gently instead of with a jolt
  let q = 0, vq = 0; // comic squash: 0 at rest, +0.28 right after a bump (wider and flatter), springs back like jelly
  const comic = !!opts.comic;
  const hitR = size * 0.42; // body plus the inner half of the wings

  // comic: three small stars that circle above the head while GEO is dizzy. Built once, hidden until a bump; WAAPI moves them on
  // transform and opacity only, so they cost nothing between bumps.
  let stars: HTMLElement | null = null;
  let starAnims: Animation[] = [];
  if (comic) {
    el.style.position = "relative";
    stars = document.createElement("span");
    stars.className = "geo-stars";
    // centre of the circle: just above GEO's head (the satellite is drawn tilted, its head sits left of centre)
    stars.style.cssText = "position:absolute;left:46%;top:16%;width:0;height:0;pointer-events:none;opacity:0";
    const w = Math.round(size * 0.15);
    for (let i = 0; i < 3; i++) {
      const st = document.createElement("span");
      st.style.cssText = `position:absolute;left:${-w / 2}px;top:${-w / 2}px;width:${w}px;height:${w}px`;
      st.innerHTML = `<svg viewBox="0 0 20 20" width="${w}" height="${w}" focusable="false" aria-hidden="true"><path d="M10 1.5l2.5 5.3 5.8.7-4.3 4 1.1 5.7L10 14.4l-5.1 2.8 1.1-5.7-4.3-4 5.8-.7z" fill="${i === 1 ? "#E8EEF3" : "#FC734D"}" stroke="#02070A" stroke-width="1.4" stroke-linejoin="round"/></svg>`;
      stars.append(st);
    }
    el.append(stars);
  }
  /** start the stars: a flat ellipse lap (near side bigger and brighter, far side smaller and dimmer), held for the dizzy spell */
  function playStars() {
    if (!stars || typeof stars.animate !== "function") return;
    for (const a of starAnims) a.cancel();
    starAnims = [];
    const rx = size * 0.3, ry = size * 0.085, N = 16;
    const frames: Keyframe[] = [];
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2, front = (Math.sin(a) + 1) / 2;
      frames.push({
        transform: `translate(${(Math.cos(a) * rx).toFixed(1)}px,${(Math.sin(a) * ry).toFixed(1)}px) rotate(${(i / N) * 360}deg) scale(${(0.7 + 0.3 * front).toFixed(2)})`,
        opacity: (0.55 + 0.45 * front).toFixed(2),
      });
    }
    Array.from(stars.children).forEach((st, i) => {
      starAnims.push((st as HTMLElement).animate(frames, { duration: STAR_LAP_MS, iterations: Math.ceil(DIZZY_MS / STAR_LAP_MS) + 1, iterationStart: i / 3 }));
    });
    // the group fades in fast with the hit and out over the last 0.3 s of the spell
    starAnims.push(stars.animate([{ opacity: 0 }, { opacity: 1, offset: 0.08 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], { duration: DIZZY_MS, easing: "ease-out" }));
  }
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
      // (a dizzy GEO does not change sides: it is busy being knocked back)
      if (homes.length > 1 && performance.now() >= dizzyUntil) homeIdx = sideIndex(homeIdx, px / Math.max(1, innerWidth));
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
    get sx() { return 1 + q; },
    get sy() { return 1 - q * 0.85; },
    get dizzy() { return performance.now() < dizzyUntil; },
    place(nx, ny) { x = nx; y = ny; vx = vy = 0; gx = nx; gy = ny; },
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
      // "side" chases a low-passed goal, so the start of a switch eases in instead of jumping to full acceleration
      if (opts.mode === "side") {
        const f = 1 - Math.exp(-dt / SIDE_SPRING.tau);
        gx += (tg.x - gx) * f; gy += (tg.y - gy) * f;
      } else { gx = tg.x; gy = tg.y; }
      // follow: a lively spring with some lag; shy: a slow, heavily damped drift; calm: a soft spring that settles without overshoot;
      // side: a calm glide across with one gentle overshoot (SIDE_SPRING). A comic bump softens the spring to a third while GEO is
      // dizzy, so the knock-back travels and GEO drifts home lazily instead of snapping back.
      const dz = comic && now < dizzyUntil;
      let k = opts.mode === "follow" ? 24 : opts.mode === "calm" ? 14 : opts.mode === "side" ? opts.stiffness ?? SIDE_SPRING.k : 7;
      const z = opts.mode === "follow" ? 0.62 : opts.mode === "calm" ? 0.8 : opts.mode === "side" ? opts.zeta ?? SIDE_SPRING.zeta : 0.95;
      if (dz) k *= 0.33;
      const c = 2 * Math.sqrt(k) * z;
      [x, vx] = springStep(x, vx, gx, k, c, dt);
      [y, vy] = springStep(y, vy, gy, k, c, dt);
      [s, vs] = springStep(s, vs, scaleGoal(opts.home().length), k, c, dt);
      // jelly: a quick, lightly damped spring (about 2 Hz, gone in about 1 s)
      if (q !== 0 || vq !== 0) {
        [q, vq] = springStep(q, vq, 0, 170, 2 * Math.sqrt(170) * 0.2, dt);
        if (Math.abs(q) < 0.001 && Math.abs(vq) < 0.01) { q = 0; vq = 0; }
      }

      if (live && pin && interactive() && now > coolUntil) {
        const d = Math.hypot(px - x, py - y);
        if (isBump(d, pvx, pvy, hitR, opts.bumpSpeed)) {
          dizzyUntil = now + DIZZY_MS;
          const sp = Math.hypot(pvx, pvy) || 1;
          if (comic) {
            coolUntil = dizzyUntil + COMIC_COOLDOWN_MS;
            // a knock-back you can see: a fixed-strength shove along the pointer's path plus a small hop, a squash, the stars
            const kick = knockSpeed(sp);
            let kx = (pvx / sp) * kick;
            // "side", left spot: the heading text sits just left of GEO, so a shove to the left is mostly turned into spin
            if (opts.mode === "side" && homeIdx === 1 && kx < 0) kx *= 0.5;
            vx += kx; vy += (pvy / sp) * kick * 0.6 - 70;
            q = 0.28; vq = 0;
            playStars();
          } else {
            coolUntil = dizzyUntil + COOLDOWN_MS;
            // the push carries the pointer's direction, capped so GEO never leaves the screen in one go
            const s = Math.min(1, 900 / sp) * 0.75;
            vx += pvx * s; vy += pvy * s;
          }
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
      // comic: a slower, wider wobble that fades linearly, so it is still readable in the second half of the spell
      rot = comic ? lean + Math.sin(t * 9) * 16 * wob : lean + Math.sin(t * 13) * 12 * wob * wob;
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
      const sq = q !== 0 ? ` scale(${(1 + q).toFixed(3)},${(1 - q * 0.85).toFixed(3)})` : "";
      el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%) rotate(${rot.toFixed(2)}deg)${sq}`;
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
      return moving || Math.hypot(tx - x, ty - y) > 0.5 || Math.hypot(vx, vy) > 2 || Math.abs(vs) > 0.01 || wob > 0 || q !== 0 || buddy.dizzy;
    },
    dispose() {
      for (const a of starAnims) a.cancel();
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
