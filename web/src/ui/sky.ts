import { prefersReducedMotion } from "./dom";

interface Star { x: number; y: number; r: number; phase: number }

/**
 * Space backdrop drawn behind the page: stars, a planet that grows as you scroll down (the
 * "zoom onto Earth"), and a small satellite circling it. Placeholder art until the Figma look is approved.
 */
export function initSky(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const still = prefersReducedMotion();
  let w = 0;
  let h = 0;
  let stars: Star[] = [];

  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    stars = Array.from({ length: Math.round((w * h) / 9000) }, () => ({
      x: Math.random() * w, y: Math.random() * h, r: Math.random() * 1.1 + 0.2, phase: Math.random() * Math.PI * 2,
    }));
  };

  const draw = (t: number) => {
    ctx.clearRect(0, 0, w, h);
    for (const s of stars) {
      ctx.globalAlpha = still ? 0.6 : 0.35 + 0.35 * Math.sin(t / 1400 + s.phase);
      ctx.fillStyle = "#cfe6ff";
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    const zoom = Math.min(window.scrollY / Math.max(h, 1), 1);
    const base = Math.min(w, h) * 0.34;
    const radius = base * (1 + 1.1 * zoom);
    const cx = w * (0.68 - 0.18 * zoom);
    const cy = h * (0.62 + 0.3 * zoom);
    ctx.globalAlpha = 1 - 0.7 * zoom; // dims as you scroll so the interface stays readable in front of it

    const body = ctx.createRadialGradient(cx - radius * 0.35, cy - radius * 0.4, radius * 0.1, cx, cy, radius);
    body.addColorStop(0, "#2a74c9");
    body.addColorStop(0.55, "#0e3b6e");
    body.addColorStop(1, "#040a12");
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = "rgba(63, 191, 136, 0.5)";
    for (const [dx, dy, rr] of [[-0.25, -0.15, 0.22], [0.2, 0.1, 0.16], [-0.05, 0.4, 0.12]]) {
      ctx.beginPath();
      ctx.ellipse(cx + dx * radius, cy + dy * radius, rr * radius * 1.3, rr * radius * 0.8, 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.globalAlpha = 1;

    if (zoom < 0.85) {
      const angle = still ? 0.8 : t / 6000;
      const ox = radius * 1.45;
      const oy = radius * 0.42;
      const sx = cx + Math.cos(angle) * ox;
      const sy = cy + Math.sin(angle) * oy - Math.sin(angle) * radius * 0.25;
      ctx.globalAlpha = 1 - zoom / 0.85;
      ctx.strokeStyle = "rgba(155, 203, 255, 0.25)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(cx, cy - radius * 0.1, ox, oy, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "#e6f0f8";
      ctx.fillRect(sx - 4, sy - 2, 8, 4);
      ctx.fillStyle = "#9bcbff";
      ctx.fillRect(sx - 9, sy - 1, 4, 2);
      ctx.fillRect(sx + 5, sy - 1, 4, 2);
      ctx.globalAlpha = 1;
    }
  };

  const loop = (t: number) => {
    draw(t);
    if (!still) requestAnimationFrame(loop);
  };

  resize();
  window.addEventListener("resize", () => { resize(); draw(performance.now()); });
  if (still) window.addEventListener("scroll", () => draw(performance.now()), { passive: true });
  requestAnimationFrame(loop);
}
