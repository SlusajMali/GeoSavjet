// The tree that heals: generated once, drawn on a 2D canvas as a function of health (0 dead, 1 alive).
import { HH, View, cl, lerp, rng, sm } from "./story";

interface Leaf { t: number; side: number; ang: number; size: number }
interface Node {
  par: Node | null; depth: number; ang: number; len: number; w: number; birth: number; kids: Node[];
  ph: number; broken: boolean; leafStart: number; dry: boolean; leaves: Leaf[]; fruit: boolean; v: number; bend: number;
}
interface Groups { dry: number[]; live: number[][]; fruit: number[]; barkDark: string }

const MAXD = 7;
const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => Math.round(lerp(v, b[i], t)));
const rgb = (c: number[]) => `rgb(${c[0]},${c[1]},${c[2]})`;
const BARK0 = [106, 98, 88], BARK1 = [78, 54, 42];
const AUT = ["#a8872f", "#b08a3c", "#9a7a35", "#a8782f"].map(hex);
const GRN = ["#4f8a4a", "#3f7a45", "#6a9a4e", "#2f6a3f"].map(hex);
const DEEP = ["#2f6a3f", "#27593a", "#3a7545", "#1f4d3a"].map(hex);

export function createTree(canvas: HTMLCanvasElement, rm: boolean) {
  const tx = canvas.getContext("2d")!;
  const R = rng(7), nodes: Node[] = [];
  function mk(par: Node | null, depth: number, ang: number, len: number, w: number, birth: number): Node {
    const n: Node = { par, depth, ang, len, w, birth, kids: [], ph: R() * 6.28, broken: false, leafStart: 0.25 + R() * 0.5, dry: R() < 0.12, leaves: [], fruit: false, v: Math.floor(R() * 4), bend: (R() - 0.5) * (depth ? 22 : 6) };
    nodes.push(n); if (par) par.kids.push(n); return n;
  }
  // a leader that keeps going up and shorter side branches, so the crown is lopsided like a real tree
  function grow(n: Node) {
    if (n.depth >= MAXD) return;
    const d = n.depth, side = R() < 0.5 ? -1 : 1;
    n.broken = d === 3 || d === 4 ? R() < 0.25 : d === 2 ? R() < 0.08 : false;
    let specs: number[][];
    if (d === 0) specs = [[-side * (22 + R() * 10), 0.78, 0.74], [side * (3 + R() * 8), 0.85, 0.78], [side * (24 + R() * 12), 0.7, 0.64]];
    else if (R() < 0.18) specs = [[-side * (30 + R() * 16), 0.54, 0.55], [side * (5 + R() * 10), 0.74, 0.7], [side * (30 + R() * 16), 0.56, 0.55]];
    else specs = [[side * (5 + R() * 12), 0.76, 0.7], [-side * (26 + R() * 22), 0.56, 0.55]];
    for (const [a, lf, wf] of specs) {
      const dd = d + 1;
      let birth = dd <= 5 ? 0 : dd === 6 ? 0.12 + R() * 0.08 : 0.38 + R() * 0.08;
      if (n.broken) birth = Math.max(birth, 0.28 + R() * 0.1);
      const c = mk(n, dd, a, n.len * lf * (0.9 + R() * 0.2), n.w * wf, birth);
      if (dd >= 5) {
        const cnt = dd === 5 ? 1 : dd === 6 ? 2 : 3;
        for (let i = 0; i < cnt; i++) c.leaves.push({ t: 0.45 + R() * 0.55, side: (R() < 0.5 ? -1 : 1) * (2 + R() * 7), ang: ((R() < 0.5 ? -1 : 1) * (25 + R() * 55) * Math.PI) / 180, size: 11 + R() * 7 });
      }
      if (dd === MAXD && R() < 0.15) c.fruit = true;
      grow(c);
    }
  }
  const root = mk(null, 0, 0, 165, 34, 0);
  grow(root);

  let G: Groups;
  function seg(x: number, y: number, x2: number, y2: number, h0: number, h1: number, a: number) {
    const nx = -Math.sin(a), ny = Math.cos(a);
    tx.beginPath(); tx.moveTo(x + nx * h0, y + ny * h0); tx.lineTo(x2 + nx * h1, y2 + ny * h1); tx.lineTo(x2 - nx * h1, y2 - ny * h1); tx.lineTo(x - nx * h0, y - ny * h0); tx.closePath(); tx.fill();
  }
  function rec(n: Node, x: number, y: number, absAng: number, h: number, t: number, bark: string) {
    const g = n.birth <= 0 ? 1 : cl((h - n.birth) / 0.2);
    if (g <= 0) return;
    const eg = g * g * (3 - 2 * g);
    const rel = n.depth === 0 ? 0 : n.ang * (1 + (1 - h) * 0.5) + Math.sign(n.ang || 1) * (1 - h) * 3.5 * n.depth;
    const sw = rm ? 0 : Math.sin(t * 0.9 + n.ph) * (0.3 + h * 1.2) * (n.depth / MAXD);
    const aa = absAng + rel + sw, a = (aa * Math.PI) / 180;
    const aaEnd = aa + n.bend * (0.5 + 0.5 * (1 - h)), a2 = (aaEnd * Math.PI) / 180; // each branch bends once, dead ones more
    const L = n.len * (n.broken ? 0.5 : 1) * eg;
    const xm = x + Math.cos(a) * L * 0.5, ym = y + Math.sin(a) * L * 0.5;
    const x1 = xm + Math.cos(a2) * L * 0.5, y1 = ym + Math.sin(a2) * L * 0.5;
    const w0 = n.w * (0.45 + 0.55 * eg), hw0 = w0 / 2, hwm = (w0 * 0.85) / 2, hw1 = (w0 * 0.7) / 2;
    tx.fillStyle = bark;
    seg(x, y, xm, ym, hw0, hwm, a); seg(xm, ym, x1, y1, hwm, hw1, a2);
    if (hw1 > 2) { tx.beginPath(); tx.arc(x1, y1, hw1, 0, 6.2832); tx.fill(); }
    if (hwm > 2) { tx.beginPath(); tx.arc(xm, ym, hwm, 0, 6.2832); tx.fill(); }
    if (n.depth <= 3 && hw0 > 3) {
      const nx = -Math.sin(a), ny = Math.cos(a);
      tx.strokeStyle = G.barkDark; tx.lineWidth = 1.3; tx.beginPath(); tx.moveTo(x + nx * hw0 * 0.35, y + ny * hw0 * 0.35); tx.lineTo(x1 + nx * hw1 * 0.35, y1 + ny * hw1 * 0.35); tx.stroke();
    }
    const nx = -Math.sin(a2), ny = Math.cos(a2);
    if (n.depth >= 5) {
      const dryAmt = n.dry ? 1 - sm((h - 0.12) / 0.3) : 0, lf = sm((h - n.leafStart) / 0.25);
      for (const l of n.leaves) {
        const px = x + (x1 - x) * l.t + nx * l.side, py = y + (y1 - y) * l.t + ny * l.side, rot = a + l.ang;
        if (dryAmt > 0.02) G.dry.push(px, py, rot, l.size * 0.62 * dryAmt);
        if (lf > 0.02) G.live[n.v].push(px, py, rot, l.size * lf);
      }
      if (n.fruit && h > 0.85) G.fruit.push(x1, y1, 5 * sm((h - 0.85) / 0.15));
    }
    for (const k of n.kids) rec(k, x1, y1, aaEnd, h, t, bark);
  }
  function ell(arr: number[], col: string) {
    tx.fillStyle = col; tx.beginPath();
    for (let i = 0; i < arr.length; i += 4) {
      const rx = arr[i + 3];
      tx.moveTo(arr[i] + Math.cos(arr[i + 2]) * rx, arr[i + 1] + Math.sin(arr[i + 2]) * rx);
      tx.ellipse(arr[i], arr[i + 1], rx, rx * 0.48, arr[i + 2], 0, 6.2832);
    }
    tx.fill();
  }

  return function draw(h: number, x0: number, t: number, view: View) {
    tx.setTransform(view.k, 0, 0, view.k, 0, 0); tx.clearRect(0, 0, view.W, HH);
    const bark = rgb(mix(BARK0, BARK1, sm(h / 0.6)));
    G = { dry: [], live: [[], [], [], []], fruit: [], barkDark: rgb(mix(BARK0, BARK1, sm(h / 0.6)).map((v) => Math.round(v * 0.72))) };
    rec(root, x0, 905, -90, h, t, bark);
    ell(G.dry, "#7b5a35");
    const a = sm((h - 0.3) / 0.4), b = sm((h - 0.75) / 0.25);
    for (let v = 0; v < 4; v++) ell(G.live[v], rgb(mix(mix(AUT[v], GRN[v], a), DEEP[v], b)));
    if (G.fruit.length) {
      tx.fillStyle = "#7A2230"; tx.beginPath();
      for (let i = 0; i < G.fruit.length; i += 3) { tx.moveTo(G.fruit[i] + G.fruit[i + 2], G.fruit[i + 1]); tx.arc(G.fruit[i], G.fruit[i + 1], G.fruit[i + 2], 0, 6.2832); }
      tx.fill();
    }
  };
}
