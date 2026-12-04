// Cheap 2D starfield backdrop: small white and yellow dots on midnight black, slow twinkle, a faint blue horizon glow at the bottom.
export function initStarfield(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d")!;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let w = 0, h = 0;
  const bg = document.createElement("canvas");
  // fixed seed: every page draws the same sky, so moving between sections keeps the same background
  let seed = 20261101;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const stars = Array.from({ length: 260 }, () => ({
    x: rnd(), y: rnd(), r: 0.4 + rnd() * 1.1, p: rnd() * 6.28, s: 0.4 + rnd() * 1.2,
    c: rnd() < 0.18 ? "255,236,170" : "232,238,243",
  }));
  const resize = () => {
    const dpr = Math.min(devicePixelRatio, 2);
    w = innerWidth; h = innerHeight;
    canvas.width = w * dpr; canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // the night fill and the horizon glow never change: painted once per size into a cached layer, copied each frame
    bg.width = canvas.width; bg.height = canvas.height;
    const b = bg.getContext("2d")!;
    b.setTransform(dpr, 0, 0, dpr, 0, 0);
    b.fillStyle = "#02070A";
    b.fillRect(0, 0, w, h);
    const g = b.createRadialGradient(w * 0.5, h * 1.25, 0, w * 0.5, h * 1.25, h * 0.9);
    g.addColorStop(0, "rgba(2,151,222,.22)");
    g.addColorStop(1, "rgba(2,151,222,0)");
    b.fillStyle = g;
    b.fillRect(0, 0, w, h);
  };
  // the twinkle is a slow sine (under 2 rad/s), so 30 frames a second look the same as 60 and halve the canvas work on every page
  let last = -1e9;
  const draw = (t: number) => {
    if (!reduced) {
      requestAnimationFrame(draw);
      if (t - last < 32) return;
      last = t;
    }
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(bg, 0, 0);
    ctx.restore();
    for (const s of stars) {
      const a = reduced ? 0.7 : 0.45 + 0.4 * Math.sin((t / 1000) * s.s + s.p);
      ctx.fillStyle = `rgba(${s.c},${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(s.x * w, s.y * h, s.r, 0, 6.2832);
      ctx.fill();
    }
  };
  resize();
  // resizing clears the canvas: draw at once, the loop then carries on
  addEventListener("resize", () => { resize(); last = -1e9; if (reduced) draw(0); });
  requestAnimationFrame(draw);
}
