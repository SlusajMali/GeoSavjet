// Static star field behind Moja parcela: drawn once per size, no animation loop, no twinkle, no parallax.

const AREA_PER_STAR = 16_600; // px², about 260 stars on a 1440 x 4300 section
const COLOURS: [string, number][] = [["#E8EEF3", 0.7], ["#9FD9F5", 0.18], ["#BFEBD2", 0.12]];

/** mulberry32: a fixed seed gives the same sky on every visit */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MAX_BACKING_PX = 16e6; // iOS Safari draws nothing on a canvas above about 16.7 M pixels

/** Device pixel ratio for the backing store: at most 2, lowered (down to 1) until w * h * dpr² fits MAX_BACKING_PX. */
export function backingDpr(w: number, h: number, deviceDpr: number): number {
  const dpr = Math.min(2, deviceDpr || 1);
  return Math.max(1, Math.min(dpr, Math.sqrt(MAX_BACKING_PX / Math.max(1, w * h))));
}

export function drawStars(canvas: HTMLCanvasElement, seed = 20261124): void {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  const dpr = backingDpr(w, h, devicePixelRatio);
  // floor, not round: a rounded-up size can pass the 16 M px limit
  canvas.width = Math.floor(w * dpr);
  canvas.height = Math.floor(h * dpr);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const r = rng(seed);
  const count = Math.round((w * h) / AREA_PER_STAR);
  for (let i = 0; i < count; i++) {
    const x = r() * w, y = r() * h, rad = 0.5 + r(), alpha = 0.12 + r() * 0.3;
    let pick = r(), colour = COLOURS[0][0];
    for (const [c, share] of COLOURS) { if (pick < share) { colour = c; break; } pick -= share; }
    ctx.globalAlpha = alpha;
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}
