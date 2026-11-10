// Ekološka svijest: a scroll story over the photo layers. One number p (0 to 9, the slide position) drives photos, panels, tree and leaves.
// ?debug&at=2.5 pins p for screenshots, ?debug&bare hides the slides.
import { initShell } from "../site/shell";
import "../site/ekoloska.css";
import { geoSvg, initGeo } from "../site/geo";
import { openGeo } from "../site/geo-hook";
import { HH, N, View, cl, health, sm, treeX } from "../site/ekoloska/story";
import { createTree } from "../site/ekoloska/tree";
import { createLeaves } from "../site/ekoloska/leaves";
import { drawBars, drawSkadar } from "../site/ekoloska/charts";

const q = new URLSearchParams(location.search);
const debug = q.has("debug");
const manual = debug && q.get("at") !== null ? parseFloat(q.get("at")!) : null;
if (debug && q.has("bare")) document.body.classList.add("bare");
const RM = matchMedia("(prefers-reduced-motion: reduce)").matches;

// GEO: on wide screens the satellite sits in the bottom-left window corner, in the Ekološka colours, as a real button with a short
// label ("Pitaj GEO") that opens the GEO panel; the shared corner launcher would sit on the slide panels, so it is off there. On a phone
// the button is hidden and the shared launcher appears instead.
initShell({ active: "ekoloska", locked: true, starfield: false, geo: { launcher: "phone" } });
initGeo();
const geoBtn = document.getElementById("geo-slot") as HTMLButtonElement;
const geoSat = geoBtn.querySelector<HTMLElement>(".eko-geo-sat")!;
geoSat.innerHTML = geoSvg("sec-ekoloska").replace(' role="button" tabindex="0"', ' aria-hidden="true" focusable="false"').replace(/<title>GEO<\/title>/, "");
const geoChar = geoSat.querySelector<SVGElement>("svg");
geoBtn.addEventListener("click", () => openGeo());
// the whole button counts as GEO's hover: wings open, it smiles (the SVG reacts to .is-hover)
geoBtn.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") geoChar?.classList.add("is-hover"); });
geoBtn.addEventListener("pointerleave", () => geoChar?.classList.remove("is-hover"));

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const stage = $("#stage"), ash = $("#ash"), prog = $("#prog"), tc = $<HTMLCanvasElement>("#tree"), lc = $<HTMLCanvasElement>("#leaves");
const slides = [...document.querySelectorAll<HTMLElement>(".slide")];
const bgs = [...document.querySelectorAll<HTMLElement>(".bg1")];
const BAND = 90;

// ---- charts ----
drawBars(document.getElementById("bars"));
drawSkadar(document.getElementById("sk") as SVGElement | null);

// ---- the stage: 1440 x 900 scaled to fit the window; on a phone the stage is the window and the layout is stacked (see ekoloska.css) ----
const view: View = { W: 1440, k: 1 };
// Phone: a paper sheet sits under the band and its slide's text panel sits at the bottom. On a short phone the two overlapped and the
// panel hid the sheet's source line, so each sheet is scaled to fit the height that its own panel leaves free (never below half size).
const SHEET_TOP = 100, GAP = 10;
function fitSheets(widthScale: number) {
  for (const s of slides) {
    const sheet = s.querySelector<HTMLElement>(".sheet"), panel = s.querySelector<HTMLElement>(".panel");
    if (!sheet || !panel) continue;
    const free = innerHeight - SHEET_TOP - (panel.offsetHeight + 12) - GAP;
    const k = Math.max(0.5, Math.min(widthScale, free / Math.max(1, sheet.offsetHeight)));
    sheet.style.setProperty("--ms", k.toFixed(4));
  }
}
// leaves cover the whole window width, not only the 1440 wide stage (wide screens left empty bands at both sides)
const lview: View = { W: 1440, k: 1 };
function layout() {
  const dpr = Math.min(2, devicePixelRatio || 1);
  const mobile = innerWidth <= 820;
  document.body.classList.toggle("m", mobile);
  let cssW: number, cssH: number, s: number;
  if (mobile) {
    cssW = innerWidth; cssH = innerHeight; s = innerHeight / HH; // canvases draw in a space that is 900 high
    stage.style.width = cssW + "px"; stage.style.height = cssH + "px"; stage.style.transform = "none";
    const ws = Math.min(1, (innerWidth - 24) / 560);
    stage.style.setProperty("--ms", String(ws));
    fitSheets(ws);
    view.W = innerWidth / s;
  } else {
    s = Math.min(innerWidth / 1440, innerHeight / HH);
    cssW = 1440; cssH = HH;
    stage.style.width = "1440px"; stage.style.height = HH + "px";
    // back from a phone-sized window: the sheets return to their design size
    stage.style.removeProperty("--ms");
    slides.forEach((sl) => sl.querySelector<HTMLElement>(".sheet")?.style.removeProperty("--ms"));
    stage.style.transform = `translate(${((innerWidth - 1440 * s) / 2).toFixed(2)}px,${((innerHeight - HH * s) / 2).toFixed(2)}px) scale(${s.toFixed(4)})`;
    view.W = 1440;
  }
  view.k = Math.min(2, dpr * s);
  tc.style.width = cssW + "px"; tc.style.height = cssH + "px";
  tc.width = Math.round(view.W * view.k); tc.height = Math.round(HH * view.k);
  // leaf canvas lives on the body, full window wide, as tall as the scaled stage, centred like the stage
  lview.W = innerWidth / s; lview.k = view.k;
  lc.style.cssText = `position:fixed;left:0;top:${mobile ? 0 : ((innerHeight - HH * s) / 2).toFixed(2)}px;width:${innerWidth}px;height:${mobile ? cssH : HH * s}px;z-index:3;pointer-events:none`;
  lc.width = Math.round(lview.W * lview.k); lc.height = Math.round(HH * lview.k);
}
layout();
addEventListener("resize", layout);
// the serif fonts change the panel heights that fitSheets measures
void document.fonts?.ready.then(() => {
  layout(); lastKey = ""; leavesKey = "";
  if (manual !== null || RM) render(P, manual !== null ? 2.0 : 0); // no frame loop in these modes: redraw the resized canvases once
});

const drawTree = createTree(tc, RM);
document.body.appendChild(lc); // out of the scaled stage so it can span the window
const drawLeaves = createLeaves(lc, RM);

// ---- Marcus Vane style text: headings rise letter by letter, preloader counts to 100 and wipes up ----
function split(el: HTMLElement, step: number, base: number) {
  const txt = el.textContent ?? "";
  el.textContent = "";
  // the letters are hidden from screen readers; the words stay readable as one hidden text node (an aria-label on a plain span,
  // as on the big "1991", is ignored by screen readers)
  const sr = document.createElement("span");
  sr.className = "sr"; sr.textContent = txt;
  el.appendChild(sr);
  let i = 0;
  const words = txt.split(" ");
  words.forEach((w, wi) => {
    const ws = document.createElement("span");
    ws.className = "w"; ws.setAttribute("aria-hidden", "true");
    [...w].forEach((ch) => {
      const l = document.createElement("span");
      l.className = "l"; l.style.setProperty("--d", base + i * step + "ms"); l.textContent = ch;
      ws.appendChild(l); i++;
    });
    el.appendChild(ws);
    if (wi < words.length - 1) el.appendChild(document.createTextNode(" "));
  });
}
document.querySelectorAll<HTMLElement>(".panel h2").forEach((h) => split(h, 22, 140));
{
  const big = document.querySelector<HTMLElement>(".big");
  if (big) {
    const n = big.firstChild!, s = document.createElement("span");
    s.textContent = n.textContent; big.replaceChild(s, n); split(s, 90, 200);
  }
}
let waiting = false;
{
  const pre = document.getElementById("pre")!;
  if (manual !== null || RM) pre.remove();
  else {
    waiting = true;
    document.documentElement.style.overflow = "hidden";
    scrollTo(0, 0);
    const pn = document.getElementById("pn")!, t0 = performance.now();
    const tick = (now: number) => {
      const f = Math.min(1, (now - t0) / 2000);
      pn.textContent = String(Math.round(f * 100));
      if (f < 1) requestAnimationFrame(tick);
      else {
        pre.classList.add("fade");
        setTimeout(() => {
          pre.classList.add("go"); waiting = false; document.documentElement.style.overflow = "";
          setTimeout(() => pre.remove(), 800);
        }, 500);
      }
    };
    requestAnimationFrame(tick);
  }
}

// ---- slides, photos, progress ----
// The DOM is written only when the scroll position (or the window) changed, and per slide only when its own values changed: an idle
// page used to restyle all ten slides and relayout the progress bar on every frame while only the tree sways.
const parts = slides.map((s) => [...s.querySelectorAll<HTMLElement>(".panel,.sheet,.big")]);
const last = slides.map(() => ({ o: "", vis: "", on: false, tr: "", ph: "" }));
let lastKey = "", ashVal = "", ashVis = "";
const set = (el: HTMLElement, prop: "opacity" | "visibility" | "transform", v: string, prev: string) => { if (v !== prev) el.style[prop] = v; return v; };
function paint(p: number) {
  const h = health(p), w = RM ? 0.3 : 0.04;
  const key = `${p.toFixed(5)}|${waiting}|${innerWidth}x${innerHeight}`;
  if (key === lastKey) return h;
  lastKey = key;
  slides.forEach((s, i) => {
    const L = last[i];
    const si = i === 0 ? 1 : sm((p - (i - 0.51 - w / 2)) / w), so = i === N - 1 ? 0 : sm((p - (i + 0.51 - w / 2)) / w), o = si * (1 - so);
    const op = o > 0.001 ? o.toFixed(3) : "0", vis = o > 0.001 ? "visible" : "hidden";
    const b = bgs[i];
    if (op !== L.o) { s.style.opacity = op; b.style.opacity = op; L.o = op; }
    if (vis !== L.vis) { s.style.visibility = vis; b.style.visibility = vis; L.vis = vis; }
    const on = Math.abs(p - i) < 0.5 && !waiting;
    if (on !== L.on) { s.classList.toggle("on", on); L.on = on; }
    if (vis === "hidden") return; // nothing to move on a slide nobody sees
    const d = cl(p - i, -1, 1);
    const tr = RM ? "" : `translateY(${(d * 30).toFixed(1)}px)`;
    if (tr !== L.tr) {
      parts[i].forEach((el) => { el.style.transform = tr + (el.classList.contains("sheet") ? " scale(var(--ms,1))" : "") || "none"; });
      L.tr = tr;
    }
    L.ph = set(b.firstElementChild as HTMLElement, "transform", RM ? "none" : `scale(${(1.05 - d * 0.05).toFixed(4)})`, L.ph);
  });
  // the grey wash blends the whole window: once the tree is healthy it is switched off instead of blending at opacity 0
  const a = (1 - sm(h / 0.8)) * 0.85;
  ashVal = set(ash, "opacity", a.toFixed(3), ashVal);
  ashVis = set(ash, "visibility", a > 0.001 ? "visible" : "hidden", ashVis);
  // the progress bar grows by transform (composited), not by height (layout on every frame)
  prog.style.transform = `scaleY(${(p / (N - 1)).toFixed(4)})`;
  return h;
}
let leavesKey = "";
function render(p: number, t: number) {
  p = cl(p, 0, N - 1);
  const h = paint(p);
  drawTree(h, treeX(p, view.W, RM), t, view);
  // the leaves depend on the scroll position only, so a still page does not redraw them
  const lk = `${p.toFixed(5)}|${lview.W}|${lview.k}`;
  if (lk !== leavesKey) { leavesKey = lk; drawLeaves(p, h, lview); }
}

let P = 0;
const sizeProg = () => { prog.style.height = innerHeight - BAND - 8 + "px"; };
sizeProg();
addEventListener("resize", () => { sizeProg(); lastKey = ""; leavesKey = ""; });

// ---- drive ----
if (manual !== null) {
  document.querySelector<HTMLElement>(".runway")!.style.height = "900px";
  P = cl(manual, 0, N - 1);
  render(P, 2.0);
  addEventListener("resize", () => render(P, 2.0));
} else {
  // the scroll range is read once per resize, not in every scroll event (that read forced a layout right after the frame's writes)
  let range = 1;
  const measure = () => { range = Math.max(1, document.body.scrollHeight - innerHeight); };
  measure();
  addEventListener("resize", measure);
  const f = () => { P = cl((scrollY / range) * (N - 1), 0, N - 1); };
  addEventListener("scroll", f, { passive: true });
  f();
  if (RM) {
    const once = () => { f(); render(P, 0); };
    addEventListener("scroll", once, { passive: true });
    addEventListener("resize", once);
    once();
  } else {
    const loop = (now: number) => { render(P, now / 1000); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }
}
