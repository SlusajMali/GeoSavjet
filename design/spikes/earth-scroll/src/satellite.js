// Cursor satellite: NASA's Landsat 8 model (NASA 3D Resources) rendered at 24 x 24 px into a sprite sheet
// (bake.html), shown at 48 px with nearest-neighbour scaling. Frames are yaw angles, so it banks toward
// the direction it moves. Nothing here is drawn by hand.
const FRAMES = 13; // yaw -60 .. +60 degrees, frame 6 is straight
const SIZE = 48;
const OFFSET = { x: 16, y: 18 }; // sits below-right of the pointer tip

export function initSatellite({ follow, park }) {
  const el = document.getElementById("sat");
  el.style.setProperty("--frames", FRAMES);
  const setFrame = (f) => { el.style.backgroundPositionX = `${-f * SIZE}px`; };
  setFrame(6);

  if (!follow) {
    // touch, reduced motion, no WebGL: still sprite parked beside the selected option, moves with the page
    park.appendChild(el);
    el.classList.add("is-parked", "is-on");
    return { hide() { el.classList.add("is-gone"); } };
  }

  let x = innerWidth * 0.6, y = innerHeight * 0.5, tx = x, ty = y, vx = 0;
  let hasPointer = false, armed = false, gone = false, raf = 0, last = performance.now(), frame = 6;
  const avoid = () => [...document.querySelectorAll(".btn")];

  addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    tx = e.clientX + OFFSET.x; ty = e.clientY + OFFSET.y;
    if (!hasPointer) { x = tx; y = ty; hasPointer = true; }
    wake();
  }, { passive: true });
  // appears from the first scroll down toward the options
  addEventListener("scroll", () => { if (!armed && scrollY > 4) { armed = true; wake(); } }, { passive: true });

  function wake() {
    if (gone || !armed || !hasPointer) return;
    el.classList.add("is-on");
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
  }

  function tick(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    // keep the sprite off the primary button's label
    let gx = tx, gy = ty;
    for (const b of avoid()) {
      const r = b.getBoundingClientRect();
      if (gx < r.right && gx + SIZE > r.left && gy < r.bottom && gy + SIZE > r.top) { gx = r.right + 10; }
    }
    const k = 1 - Math.exp(-dt / 0.085); // short ease, about 0.25 s to settle
    const nx = x + (gx - x) * k, ny = y + (gy - y) * k;
    vx = vx * 0.8 + ((nx - x) / Math.max(dt, 1e-3)) * 0.2;
    x = nx; y = ny;
    const f = Math.round(6 + Math.max(-6, Math.min(6, vx / 140)));
    if (f !== frame) { frame = f; setFrame(f); }
    el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    const still = Math.abs(gx - x) < 0.3 && Math.abs(gy - y) < 0.3 && Math.abs(vx) < 5;
    if (still && frame === 6) { raf = 0; return; } // sleep until the pointer moves again
    raf = requestAnimationFrame(tick);
  }

  return {
    hide() { gone = true; el.classList.add("is-gone"); el.classList.remove("is-on"); },
    state: () => ({ x, y, tx, ty, frame, armed, hasPointer, gone }),
  };
}
