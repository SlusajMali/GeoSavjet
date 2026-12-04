// Landing page (Pametna poljoprivreda welcome). The planet canvas is the backdrop; the shell gives the header band, Lenis and the reveals.
import { initShell } from "../site/shell";
import "../site/landing.css";
import { createPlanet } from "../site/planet";
import { initGeo } from "../site/geo";
import { createGeoBuddy } from "../site/geo-buddy";
import { bestAreaTip, factTip, soonTip, type BestArea, type CropFact } from "../analysis/bestarea";
import { sparkle } from "../ui/sparkle";
import { pressGo } from "../ui/press";
import { prefersReducedMotion } from "../ui/dom";
import { fetchData } from "../data/fetchData";
import { CROP_REGION_NOTE } from "../ui/regions";

const q = new URLSearchParams(location.search);
// debug only: ?debug&at=0.5&orb=1.2&scan&bare pins the scroll position of the scene for screenshots
const debug = q.has("debug");
const at = debug && q.get("at") !== null ? parseFloat(q.get("at")!) : null;
if (debug && q.has("bare")) document.body.classList.add("bare");

const shell = initShell({ active: "poljoprivreda", locked: false, starfield: false, cue: true });
initGeo();

const opt = document.getElementById("opcije")!;
const satEl = document.getElementById("sat")!;
// phones: GEO and the chat launcher share one solid night bar along the bottom edge, so GEO never sits over a tile name while the grid scrolls
const bar = document.createElement("div");
bar.className = "geo-bar";
bar.setAttribute("aria-hidden", "true");
document.body.append(bar);
// GEO rides the orbit during the introduction; on the crop screen it leaves the orbit and parks in the empty side margin of the grid
// (the grid keeps its width), where it follows the scroll: its height glides to the crop under the pointer, so it keeps advising all
// the way down to the last row (owner, 2026-11-26). The margin is only 54 to 96 px wide, so GEO is drawn smaller there. On phones it
// sits in a small bar at the bottom and talks about the crop in the middle of the screen. It is decorative, not focusable, never takes clicks.
const narrow = () => innerWidth <= 900;
const BASE = () => (narrow() ? 96 : 150); // .sat width in landing.css; the orbit pose scales from it
// GEO's spot in viewport px: x and the drawn width, measured once per layout (resize, fonts) and cached, because geo-buddy reads home() every frame
// Two spots, one in each side margin: GEO stays on the side opposite the pointer (geo-buddy "side": spot 0 right, spot 1 left). He is drawn
// about 1.4 times as wide as the margin (96 to 124 px, 120 at 1440) and hugs the screen edge, so he overlaps the grid edge a little
// (the svg has empty space around the wings) but never the tile names, which sit at the tiles' lower left (yGoal aims at the upper part).
let spot: { xs: number[]; w: number } | null = null;
function measureSpot(): { xs: number[]; w: number } {
  const grid = opt.querySelector(".grid");
  if (narrow() || !grid) return { xs: [BASE() / 2 + 12], w: BASE() };
  const r = grid.getBoundingClientRect(), edge = document.documentElement.clientWidth;
  const w = Math.round(Math.max(96, Math.min(124, Math.min(r.left, edge - r.right) * 1.4)));
  return { xs: [edge - w / 2 - 2, w / 2 + 2], w };
}
// y comes from the hovered tile (document px, so scrolling carries GEO along); after the pointer leaves, GEO stays where it was
let anchorDoc: number | null = null, anchorVp = innerHeight * 0.4;
function yGoal(): number {
  if (narrow()) return innerHeight - 38; // centred in the 72 px bar (landing.css .geo-bar)
  const want = anchorDoc !== null ? anchorDoc - scrollY : anchorVp;
  return Math.min(Math.max(want, 120), Math.max(120, innerHeight - 90));
}
const resetSpots = () => { spot = null; };
addEventListener("resize", resetSpots);
document.fonts?.ready.then(resetSpots);
const buddy = createGeoBuddy({
  mode: "side",
  sec: "sec-agri",
  size: measureSpot().w,
  zeta: 1, // critically damped: GEO glides to the next row or side without a bounce
  stiffness: 26, // about 0.9 s across, calm (owner, 2026-11-26: 600 to 900 ms)
  sideScale: 1, // same size on both sides
  // the bump is a small gag here (knock-back, squash, stars, see geo-buddy.ts "comic"); a pointer just drifting past does not count
  comic: true,
  bumpSpeed: 240,
  home: () => { const y = yGoal(); return (spot ??= measureSpot()).xs.map((x) => ({ x, y })); },
});
satEl.append(buddy.el);

// hero reveals at once, the rest when it enters the viewport (shell handles [data-io])
document.querySelector(".hero")!.classList.add("in");

// the black option band slides down when the choice screen is about half way up
// The crop screen's edges are read here, once per scroll event, for GEO (it stays in view and leaves with the section)
let optBottom = innerHeight;
const onScroll = () => {
  const r = opt.getBoundingClientRect();
  optBottom = r.bottom;
  if (at === null) shell.setLocked(r.top < innerHeight * 0.55);
  // phones: "Kako radi" and "Funkcionalnosti" ran over the scrolling text of the planet screens (owner, 2026-11-10); they stay
  // out of the way until the crop screen arrives, together with the band (landing.css, 700 px and less)
  shell.header.classList.toggle("lk-off", (at === null ? r.top : (1 - at) * innerHeight) >= innerHeight * 0.55);
};
addEventListener("scroll", onScroll, { passive: true });
addEventListener("resize", onScroll);
onScroll();

// The brief header (wordmark + two links) slides away while the planet screens scroll down and returns on scroll up or at the top.
// Scroll position is native (Lenis only eases window scroll), so scrollY is the source. Not while the band is locked (crop screen on).
// One rAF-throttled passive listener; the CSS (landing.css .nav-hide) moves transform + opacity only.
{
  const top = shell.header;
  let lastY = scrollY, prevY = scrollY, tick = 0, dir = 0;
  const HIDE_AFTER = 0, HIDE_DELTA = 3, SHOW_DELTA = 3;
  const run = () => {
    tick = 0;
    const y = scrollY, step = y - prevY, nd = step > 0 ? 1 : step < 0 ? -1 : 0;
    // the anchor resets on a direction change, so slow scrolling still adds up while jitter back and forth never reaches a threshold
    if (nd && nd !== dir) { dir = nd; lastY = prevY; }
    prevY = y;
    const d = y - lastY;
    if (top.classList.contains("locked") || top.classList.contains("band-pin") || y <= 0 || top.contains(document.activeElement)) { top.classList.remove("nav-hide"); lastY = y; }
    else if (d > HIDE_DELTA && y > HIDE_AFTER) { top.classList.add("nav-hide"); lastY = y; }
    else if (d < -SHOW_DELTA) { top.classList.remove("nav-hide"); lastY = y; }
  };
  if (at === null) {
    addEventListener("scroll", () => { if (!tick) tick = requestAnimationFrame(run); }, { passive: true });
    top.addEventListener("focusin", () => top.classList.remove("nav-hide"));
  }
}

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

// the small region line under each crop name comes from the one config the Pametna poljoprivreda grid uses
document.querySelectorAll<HTMLAnchorElement>("a.tile[href*='kultura=']").forEach((a) => {
  const note = CROP_REGION_NOTE[new URL(a.href).searchParams.get("kultura") ?? ""];
  const i = a.querySelector("i");
  if (note && i) i.textContent = note;
});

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

// "Počni" and "Izaberi kulturu": the button answers first (squash, a blue fill from the press point, a cantaloupe ring
// and a label nudge, see ui/press.ts), then the page moves
document.querySelectorAll<HTMLAnchorElement>("a.btn[data-go]").forEach((b) =>
  b.addEventListener("click", (e) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    const el = document.querySelector<HTMLElement>(b.getAttribute("href")!);
    // the scroll waits until the press has really played on screen (see pressGo), not a fixed timer
    void pressGo(b, e).then((first) => { if (first && el) shell.scrollTo(el); });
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

// ---- GEO leaves the orbit on the crop screen ----
// One number, mix 0..1, moves over FREE_S seconds (ease-in-out, it is a move across the screen) and blends the orbit pose into the
// buddy's own spring pose. Runs inside the planet's frame loop, so the page keeps a single rAF loop.
const FREE_S = 0.9;
const RM = prefersReducedMotion();
const tip = document.createElement("div");
tip.className = "geo-tip";
tip.setAttribute("aria-live", "polite");
tip.innerHTML = '<p class="geo-tip-b"></p>';
document.body.append(tip);
const tipText = tip.firstElementChild as HTMLElement;
let mix = 0, wasFree = false, tipSide = "";
// GEO belongs to the crop screen only (owner, 2026-11-10): when the section scrolls away towards the footer, or a crop was picked and
// the page is leaving, GEO floats up a little and fades out (AWAY_S, ease-out); scrolling back to the crop screen brings it back
// the same way. `away` 0..1 is that exit. Until it has gone GEO also scrolls with the heading, so it never sits over the footer.
let away = 0;
const AWAY_S = 0.45, AWAY_UP = 56;
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const easeOut = (t: number) => 1 - (1 - t) ** 3;

function onSatellite(pose: { px: number; py: number; k: number; vis: number }, dt: number) {
  const goal = progress() >= 0.9 ? 1 : 0;
  if (goal && mix === 0) buddy.place(pose.px, pose.py); // leave from where the orbit had it
  mix = RM ? goal : Math.min(1, Math.max(0, mix + (goal ? dt : -dt) / FREE_S));
  const e = easeInOut(mix);
  // gone once the last row of tiles has scrolled up under the header (the footer has taken the rest), or while leaving
  const gone = document.body.classList.contains("leaving") || optBottom < innerHeight * 0.2;
  away = Math.min(1, Math.max(0, away + (gone ? dt : -dt) / AWAY_S));
  const ea = easeOut(away);
  const free = e > 0.5;
  if (free !== wasFree) { wasFree = free; satEl.classList.toggle("free", free); if (!free) hideTip(); }
  if (tipOn && away > 0) hideTip();
  // the pointer reaction is live only while GEO really sits at its spot (not scrolled off, not leaving)
  if (mix > 0) buddy.step(dt, e > 0.6 && away === 0);
  // GEO stays in view while the crop screen is on; at the end it rises and fades (no rise under reduced motion)
  const lift = -(RM ? 0 : AWAY_UP * ea) * e;
  const x = pose.px + (buddy.x - pose.px) * e, y = pose.py + (buddy.y - pose.py) * e + lift;
  const k = pose.k + (buddy.scale * ((spot ??= measureSpot()).w / BASE()) - pose.k) * e, vis = (pose.vis + (1 - pose.vis) * e) * (1 - ea * e);
  // the comic squash blends in with the free pose (orbit GEO is never squashed)
  const kx = k * (1 + (buddy.sx - 1) * e), ky = k * (1 + (buddy.sy - 1) * e);
  satEl.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%) rotate(${(buddy.rot * e).toFixed(2)}deg) scale(${kx.toFixed(3)},${ky.toFixed(3)})`;
  satEl.style.opacity = vis < 0.004 ? "0" : vis.toFixed(3);
  if (narrow()) bar.style.opacity = (vis * e).toFixed(3);
  buddy.look();
  if (tipOn) {
    // the bubble sits on the screen-centre side of GEO; its own size never needs measuring (percent translate)
    const side = x > innerWidth / 2 ? "l" : "r";
    if (side !== tipSide) { tipSide = side; tip.dataset.side = side; }
    const off = BASE() * 0.42 * k; // .sat width from landing.css times GEO's current size, no layout read
    tip.style.transform = `translate(${(side === "l" ? x - off : x + off).toFixed(1)}px,${(y - 10).toFixed(1)}px)`;
  }
}

// the tip: one fact about where the crop under the pointer does best (small table built from the real summaries and grids
// by web/scripts/best-areas.ts; fetched once, on the first hover, then cached). Each hover on the same crop shows the next
// fact, so GEO says something new: largest area, best mean score, largest share of the municipality, regional alternative.
type BestTable = {
  best: Record<string, BestArea & { name: string }>;
  facts?: Record<string, (CropFact & { name: string })[]>;
};
const seen: Record<string, number> = {};
function nextTip(table: BestTable, crop: string): string {
  const list = table.facts?.[crop];
  if (!list?.length) {
    const b = table.best[crop];
    return bestAreaTip(crop, b, b?.name);
  }
  const i = seen[crop] ?? 0;
  seen[crop] = i + 1;
  const f = list[i % list.length];
  return factTip(crop, f, f.name);
}
let bestP: Promise<BestTable | null> | null = null;
const loadBest = () =>
  (bestP ??= fetchData(import.meta.env.BASE_URL + "data/suitability/best.json")
    .then((r) => (r.ok ? (r.json() as Promise<BestTable>) : null))
    .catch(() => null));
let tipOn = false, tipFor: Element | null = null;
function hideTip() {
  if (anchorDoc !== null) { anchorVp = anchorDoc - scrollY; anchorDoc = null; }
  tipOn = false; tipFor = null; tip.classList.remove("on");
}
const cropOf = (t: HTMLElement) => t.dataset.soon ?? new URL((t as HTMLAnchorElement).href).searchParams.get("kultura");
async function showTip(a: HTMLElement) {
  if (!wasFree || away > 0) return;
  tipFor = a;
  anchorDoc = a.getBoundingClientRect().top + scrollY + a.offsetHeight * 0.32; // upper part of the tile, the name sits low
  const crop = cropOf(a);
  if (crop && a.dataset.soon) { tipText.textContent = soonTip(crop); tipOn = true; tip.classList.add("on"); return; }
  const table = await loadBest();
  if (tipFor !== a || !crop || !wasFree || away > 0) return; // the pointer moved on while the table loaded
  if (!table) { hideTip(); return; } // no data, no claim
  tipText.textContent = nextTip(table, crop);
  tipOn = true;
  tip.classList.add("on");
}
document.querySelectorAll<HTMLElement>(".opt .tile").forEach((a) => {
  a.addEventListener("pointerenter", (e) => { if (e.pointerType !== "touch") void showTip(a); });
  a.addEventListener("pointerleave", () => { if (tipFor === a) hideTip(); });
  a.addEventListener("focus", () => void showTip(a));
  a.addEventListener("blur", () => { if (tipFor === a) hideTip(); });
});

// phones have no hover: GEO talks about the crop in the middle of the screen as the grid scrolls past
addEventListener("scroll", () => {
  if (!narrow() || !wasFree) return;
  const t = document.elementFromPoint(innerWidth * 0.25, innerHeight * 0.45)?.closest<HTMLElement>(".opt .tile");
  if (t && t !== tipFor) void showTip(t);
}, { passive: true });

createPlanet(document.getElementById("gl") as HTMLCanvasElement, {
  mode: "landing",
  progress,
  satellite: satEl,
  onSatellite,
  debug: debug ? { at, orb: q.get("orb") !== null ? parseFloat(q.get("orb")!) : null, scan: q.has("scan") } : undefined,
});
