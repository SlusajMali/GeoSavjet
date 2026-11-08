// Landing page (Pametna poljoprivreda welcome). The planet canvas is the backdrop; the shell gives the header band, Lenis and the reveals.
import { initShell } from "../site/shell";
import "../site/landing.css";
import { createPlanet } from "../site/planet";
import { geoSvg, initGeo } from "../site/geo";
import { sparkle } from "../ui/sparkle";
import { prefersReducedMotion } from "../ui/dom";

const q = new URLSearchParams(location.search);
// debug only: ?debug&at=0.5&orb=1.2&scan&bare pins the scroll position of the scene for screenshots
const debug = q.has("debug");
const at = debug && q.get("at") !== null ? parseFloat(q.get("at")!) : null;
if (debug && q.has("bare")) document.body.classList.add("bare");

const shell = initShell({ active: "poljoprivreda", locked: false, starfield: false, cue: true });
initGeo();

const opt = document.getElementById("opcije")!;
const satEl = document.getElementById("sat")!;
satEl.innerHTML = geoSvg("sec-agri").replace(' role="button" tabindex="0"', ' aria-hidden="true"'); // decorative here, not focusable

// hero reveals at once, the rest when it enters the viewport (shell handles [data-io])
document.querySelector(".hero")!.classList.add("in");

// the black option band slides down when the choice screen is about half way up
const onScroll = () => { if (at === null) shell.setLocked(opt.getBoundingClientRect().top < innerHeight * 0.55); };
addEventListener("scroll", onScroll, { passive: true });
addEventListener("resize", onScroll);
onScroll();

// header links point at sections of this page: scroll instead of reloading
document.querySelectorAll<HTMLAnchorElement>('.top a[href^="/#"]').forEach((a) =>
  a.addEventListener("click", (e) => {
    const el = document.querySelector<HTMLElement>(a.getAttribute("href")!.slice(1));
    if (el) { e.preventDefault(); shell.scrollTo(el); }
  }),
);

// "Kako radi": the four tiles are a demo, one choice at a time and nothing happens
document.querySelectorAll<HTMLButtonElement>("[data-pick]").forEach((b) =>
  b.addEventListener("click", (e) => {
    b.parentElement!.querySelectorAll("[data-pick]").forEach((o) => o.setAttribute("aria-pressed", String(o === b)));
    sparkle(b, e);
  }),
);

// the choice screen: a real choice, the tile keeps its cantaloupe edge for a moment and the page follows the link
document.querySelectorAll<HTMLAnchorElement>("a.tile[href]").forEach((a) =>
  a.addEventListener("click", (e) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    a.classList.add("sel");
    // a short star burst first (skipped under reduced motion), then the grid lifts away and the next page loads
    const wait = sparkle(a, e);
    setTimeout(() => {
      document.body.classList.add("leaving");
      setTimeout(() => { location.href = a.href; }, 420);
    }, wait);
  }),
);

// "Počni" and "Izaberi kulturu": the button answers first (a cantaloupe sweep and a small press), then the page moves
document.querySelectorAll<HTMLAnchorElement>("a.btn[data-go]").forEach((b) =>
  b.addEventListener("click", (e) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    b.classList.add("go");
    const el = document.querySelector<HTMLElement>(b.getAttribute("href")!);
    setTimeout(() => { if (el) shell.scrollTo(el); }, 280);
    setTimeout(() => b.classList.remove("go"), 1100);
  }),
);

// "Počni": while the hero scrolls away the arrow turns from right to down, pointing where the page goes (back on the way up)
const arrow = document.querySelector<HTMLElement>(".hero .btn .ar");
if (arrow && at === null && !prefersReducedMotion()) {
  let raf = 0;
  const turnArrow = () => {
    raf = 0;
    const t = Math.min(1, Math.max(0, scrollY / (innerHeight * 0.3)));
    const e = 1 - (1 - t) ** 3; // ease-out over the scroll distance
    arrow.style.transform = `translateY(${e * 1.5}px) rotate(${e * 90}deg)`;
  };
  addEventListener("scroll", () => { if (!raf) raf = requestAnimationFrame(turnArrow); }, { passive: true });
  turnArrow();
}

const progress = () => (at !== null ? at : Math.min(1, Math.max(0, scrollY / Math.max(1, opt.offsetTop))));
if (at !== null) {
  // pinned pose: show every reveal and slide the page up by the same share, as the scroll would
  document.querySelectorAll("[data-io]").forEach((e) => e.classList.add("in"));
  const main = document.querySelector("main") as HTMLElement;
  const slide = () => {
    main.style.transform = `translateY(${-Math.min(1, Math.max(0, at)) * opt.offsetTop}px)`;
    requestAnimationFrame(slide);
  };
  slide();
  shell.setLocked(at > 0.97);
  document.querySelector(".cue")?.classList.toggle("off", at > 0.02);
}

createPlanet(document.getElementById("gl") as HTMLCanvasElement, {
  mode: "landing",
  progress,
  satellite: satEl,
  debug: debug ? { at, orb: q.get("orb") !== null ? parseFloat(q.get("orb")!) : null, scan: q.has("scan") } : undefined,
});
