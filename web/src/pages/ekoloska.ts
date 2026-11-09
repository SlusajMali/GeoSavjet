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
    stage.style.setProperty("--ms", String(Math.min(1, (innerWidth - 24) / 560)));
    view.W = innerWidth / s;
  } else {
    s = Math.min(innerWidth / 1440, innerHeight / HH);
    cssW = 1440; cssH = HH;
    stage.style.width = "1440px"; stage.style.height = HH + "px";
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

const drawTree = createTree(tc, RM);
document.body.appendChild(lc); // out of the scaled stage so it can span the window
const drawLeaves = createLeaves(lc, RM);

// ---- Marcus Vane style text: headings rise letter by letter, preloader counts to 100 and wipes up ----
function split(el: HTMLElement, step: number, base: number) {
  const txt = el.textContent ?? "";
  el.setAttribute("aria-label", txt);
  el.textContent = "";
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
function paint(p: number) {
  const h = health(p), w = RM ? 0.3 : 0.04;
  slides.forEach((s, i) => {
    const si = i === 0 ? 1 : sm((p - (i - 0.51 - w / 2)) / w), so = i === N - 1 ? 0 : sm((p - (i + 0.51 - w / 2)) / w), o = si * (1 - so);
    s.style.opacity = String(o); s.style.visibility = o > 0.001 ? "visible" : "hidden";
    s.classList.toggle("on", Math.abs(p - i) < 0.5 && !waiting);
    const d = cl(p - i, -1, 1);
    s.querySelectorAll<HTMLElement>(".panel,.sheet,.big").forEach((el) => { el.style.transform = (RM ? "" : `translateY(${(d * 30).toFixed(1)}px)`) + (el.classList.contains("sheet") ? " scale(var(--ms,1))" : "") || "none"; });
    const b = bgs[i];
    b.style.opacity = String(o); b.style.visibility = o > 0.001 ? "visible" : "hidden";
    (b.firstElementChild as HTMLElement).style.transform = RM ? "none" : `scale(${(1.05 - d * 0.05).toFixed(4)})`;
  });
  ash.style.opacity = ((1 - sm(h / 0.8)) * 0.85).toFixed(3);
  prog.style.height = (p / (N - 1)) * (innerHeight - BAND - 8) + "px";
  return h;
}
function render(p: number, t: number) {
  p = cl(p, 0, N - 1);
  const h = paint(p);
  drawTree(h, treeX(p, view.W, RM), t, view);
  drawLeaves(p, h, lview);
}

let P = 0;

// ---- drive ----
if (manual !== null) {
  document.querySelector<HTMLElement>(".runway")!.style.height = "900px";
  P = cl(manual, 0, N - 1);
  render(P, 2.0);
  addEventListener("resize", () => render(P, 2.0));
} else {
  const f = () => { P = cl((scrollY / Math.max(1, document.body.scrollHeight - innerHeight)) * (N - 1), 0, N - 1); };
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
