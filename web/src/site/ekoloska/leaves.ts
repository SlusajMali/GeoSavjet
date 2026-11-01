// The leaves that cover the screen between two slides: they fly in from the tree, hold, and are blown away.
import { HH, N, TX, View, cl, lerp, rng, sm } from "./story";

const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const dark = (h: string, f: number) => `rgb(${hex(h).map((v) => Math.round(v * f)).join(",")})`;
const DEADC = ["#7a5a3c", "#8c6a42", "#6a4e36", "#9a7448", "#5a4636", "#a3834f"];
const ALIVEC = ["#3f6f4a", "#5a8a4e", "#8FA67A", "#2f5d41", "#6b9a52", "#4d7f45", "#3a7545", "#7A2230", "#79a35a", "#2f6a3f", "#4f8a4a", "#a8b878"];

function sprite(col: string) {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 116;
  const g = c.getContext("2d")!;
  g.fillStyle = col; g.beginPath(); g.moveTo(8, 58); g.bezierCurveTo(70, -4, 190, -4, 248, 58); g.bezierCurveTo(190, 120, 70, 120, 8, 58); g.fill();
  g.strokeStyle = dark(col, 0.7); g.lineWidth = 3; g.beginPath(); g.moveTo(0, 58); g.lineTo(236, 58); g.stroke();
  return c;
}

interface LeafP { hx: number; hy: number; r1: number; r2: number; r3: number; cr: number; size: number; rot: number; spin: number; ph: number }

/** Leaf homes are laid out for the 1440 wide design and stretched to the real stage width. */
export function createLeaves(canvas: HTMLCanvasElement, rm: boolean) {
  const lx = canvas.getContext("2d")!;
  const SPR_D = DEADC.map(sprite), SPR_A = ALIVEC.map(sprite);
  const leaves: LeafP[] = [], RL = rng(31), COLS = 36, ROWS = 25, W0 = 1440;
  for (let i = 0; i < COLS; i++) for (let j = 0; j < ROWS; j++) {
    leaves.push({ hx: -60 + ((i + RL()) / COLS) * (W0 + 120), hy: -60 + ((j + RL()) / ROWS) * (HH + 120), r1: RL(), r2: RL(), r3: RL(), cr: RL(), size: 130 + RL() * 110, rot: RL() * 6.28, spin: (RL() - 0.5) * 5, ph: RL() * 6.28 });
  }
  const NL = leaves.length;

  return function draw(p: number, h: number, view: View) {
    const W = view.W, sx = W / W0;
    lx.setTransform(view.k, 0, 0, view.k, 0, 0); lx.clearRect(0, 0, W, HH);
    if (rm) return;
    const k = Math.floor(p);
    if (k < 0 || k > N - 2) return;
    const u = (p - k - 0.22) / 0.56;
    if (u <= 0 || u >= 1) return;
    const wind = TX[k] < 0.5 ? 1 : TX[k] > 0.5 ? -1 : k % 2 ? 1 : -1;
    const cx = W * TX[k], cy = 470, pA = sm((h - 0.1) / 0.6);
    for (let i = 0; i < NL; i++) {
      const L = leaves[i], Hs = leaves[(i + k * 307) % NL], hx = Hs.hx * sx, hy = Hs.hy;
      const dist = Math.min(1, Math.hypot(hx - cx, hy - cy) / 1300);
      const T = 0.2 + 0.17 * dist + 0.03 * L.r1, S = Math.max(0.005, T - (0.14 + 0.05 * L.r2));
      if (u < S) continue;
      const up = wind > 0 ? hx / W : (W - hx) / W, Lt = 0.56 + 0.14 * cl(up) + 0.06 * L.r3;
      let x: number, y: number, sc = 1, rot = L.rot;
      if (u < T) {
        const f = (u - S) / (T - S), e = 1 - Math.pow(1 - f, 3), sx0 = cx + (L.r2 - 0.5) * 380, sy0 = cy + (L.r3 - 0.5) * 300;
        x = lerp(sx0, hx, e) + Math.sin(f * 9 + L.ph) * 26 * (1 - e); y = lerp(sy0, hy, e) + Math.cos(f * 7 + L.ph) * 18 * (1 - e);
        sc = 0.35 + 0.65 * e; rot = L.rot + L.spin * (1 - e) * 2;
      } else if (u < Lt) {
        x = hx + Math.sin(u * 14 + L.ph) * 3; y = hy + Math.cos(u * 11 + L.ph) * 3;
      } else {
        const f = cl((u - Lt) / 0.24), e = f * f;
        x = hx + wind * (1100 + 700 * L.r2) * e + Math.sin(f * 10 + L.ph) * 40 * f; y = hy + (1100 + 400 * L.r3) * e; rot = L.rot + L.spin * f * 3;
        if (f >= 1) continue;
      }
      const s = (L.size * sc) / 256, c = Math.cos(rot) * s, d = Math.sin(rot) * s;
      lx.setTransform(view.k * c, view.k * d, -view.k * d, view.k * c, view.k * x, view.k * y);
      lx.drawImage(L.cr < pA ? SPR_A[i % 12] : SPR_D[i % 6], -128, -58);
    }
  };
}
