import "@fontsource-variable/host-grotesk/wght.css";
import "@fontsource-variable/jetbrains-mono/wght.css";
import "./style.css";
import { initSatellite } from "./satellite.js";

const root = document.documentElement;
const params = new URLSearchParams(location.search);
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const finePointer = matchMedia("(hover: hover) and (pointer: fine)").matches;
const bake = params.has("bake");
function hasWebGL() {
  try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2")); }
  catch { return false; }
}
const webgl = hasWebGL();
const live = bake || (!reduce && !params.has("still") && webgl);
root.classList.add(live ? "is-live" : "is-still");
window.__mode = { live, reduce, webgl, finePointer };

const zoom = document.getElementById("zoom");
const chips = [...document.querySelectorAll(".chip")];
const sat = initSatellite({ follow: live && finePointer && !bake, park: document.getElementById("sat-park") });

// option bar: two working options, three "uskoro"
for (const b of document.querySelectorAll("button.opt")) {
  b.addEventListener("click", () => {
    for (const o of document.querySelectorAll("button.opt")) { o.classList.toggle("is-selected", o === b); o.setAttribute("aria-pressed", String(o === b)); }
    for (const p of document.querySelectorAll(".panel")) p.hidden = p.dataset.panel !== b.dataset.opt;
  });
}
document.getElementById("start").addEventListener("click", () => {
  sat.hide();
  document.getElementById("test-note").textContent = "Analiza pokrenuta (test). Satelit je nestao.";
});

// option bar gets its --night band only while it is stuck at the top
const bar = document.getElementById("optionbar");
const checkStuck = () => bar.classList.toggle("is-stuck", bar.getBoundingClientRect().top <= 0.5 && scrollY > 0);
addEventListener("scroll", checkStuck, { passive: true });
checkStuck();

if (!live) stillMode(); else liveMode();

// ---------- reduced motion or no WebGL: still renders, native scroll, everything visible ----------
function stillMode() {
  root.classList.add("entered");
  const io = new IntersectionObserver((es) => {
    for (const e of es) {
      const on = e.isIntersecting || e.boundingClientRect.top < 0;
      root.classList.toggle("show-me", on); // swap, no crossfade (brief: reduced motion)
      document.querySelector(".scrim-zoom").style.opacity = on ? "1" : "0";
    }
  }, { threshold: 0, rootMargin: "0px 0px -50% 0px" });
  io.observe(zoom);
  const funk = document.getElementById("funkcionalnosti");
  const io2 = new IntersectionObserver((es) => {
    for (const e of es) document.querySelector(".scrim-funk").style.opacity = e.isIntersecting || e.boundingClientRect.top < 0 ? "1" : "0";
  }, { rootMargin: "0px 0px -40% 0px" });
  io2.observe(funk);
}

// ---------- live: three.js Earth, Lenis smooth scroll, GSAP ScrollTrigger ----------
async function liveMode() {
  let entered = false;
  const enter = () => { if (!entered) { entered = true; root.classList.add("entered"); } };
  // the still poster is already on screen, so the text enters as soon as the fonts are in (at most 600 ms)
  document.fonts.ready.then(enter); setTimeout(enter, 600);
  let gsap, ScrollTrigger, Lenis, earth, lenis;
  const endPx = () => zoom.offsetTop + zoom.offsetHeight - innerHeight;
  try {
    let createEarth;
    [{ gsap }, { ScrollTrigger }, { default: Lenis }, { createEarth }] = await Promise.all([
      import("gsap"), import("gsap/ScrollTrigger"), import("lenis"), import("./earth.js"),
    ]);
    gsap.registerPlugin(ScrollTrigger);

    const canvas = document.getElementById("earth");

    earth = await createEarth(canvas, { onReady: () => root.classList.add("earth-ready") });
    window.__earth = earth;
    if (bake) return; // bake.html drives stills from here

    lenis = new Lenis({ lerp: 0.09, anchors: true, autoRaf: false });
    window.__lenis = lenis;
    lenis.on("scroll", ScrollTrigger.update);
    gsap.ticker.add((t) => lenis.raf(t * 1000));
    gsap.ticker.lagSmoothing(0);

    // one progress value for the whole descent: from the top of the page to the end of the pinned zoom
    ScrollTrigger.create({
      start: 0, end: endPx, invalidateOnRefresh: true,
      onUpdate: (self) => {
        const p = self.progress;
        earth.setProgress(p);
        for (const c of chips) c.classList.toggle("on", p >= Number(c.dataset.at));
      },
    });
  } catch (err) {
    // WebGL or texture failure: fall back to the static still layout so the zoom text and chips stay visible
    console.warn("Earth live mode failed, using still mode:", err);
    root.classList.remove("is-live");
    root.classList.add("is-still");
    stillMode();
    return;
  }

  gsap.to(".hero-inner", {
    y: () => -0.18 * innerHeight, autoAlpha: 0, ease: "none",
    scrollTrigger: { trigger: ".hero", start: "top top", end: "55% top", scrub: true, invalidateOnRefresh: true },
  });
  const zt = gsap.timeline({ scrollTrigger: { trigger: zoom, start: "top 45%", end: "top top", scrub: true } });
  zt.fromTo(".scrim-zoom", { opacity: 0 }, { opacity: 1, ease: "none" }, 0)
    .fromTo(".zoom-text > .t-h1", { autoAlpha: 0, y: 28 }, { autoAlpha: 1, y: 0, ease: "power2.out" }, 0.1)
    .fromTo(".zoom-text > .zoom-line", { autoAlpha: 0, y: 20 }, { autoAlpha: 1, y: 0, ease: "power2.out" }, 0.25);
  gsap.fromTo(".scrim-funk", { opacity: 0 }, {
    opacity: 1, ease: "none",
    scrollTrigger: { trigger: "#funkcionalnosti", start: "top 95%", end: "top 35%", scrub: true },
  });
  gsap.fromTo(".optionbar .options", { y: 36, autoAlpha: 0 }, {
    y: 0, autoAlpha: 1, ease: "power2.out",
    scrollTrigger: { trigger: "#funkcionalnosti", start: "top 75%", end: "top 25%", scrub: true },
  });

  // only render while the Earth is on screen and the tab is visible
  earth.start();
  document.addEventListener("visibilitychange", () => (document.hidden ? earth.stop() : earth.start()));
  addEventListener("resize", () => earth.resize());
  ScrollTrigger.refresh();

  // perf probe for the headless check: scroll through the story and collect frame intervals
  window.__perf = async (ms = 4000) => {
    earth.stats.intervals.length = 0; earth.stats.renderMs.length = 0;
    const t0 = performance.now(), total = endPx();
    await new Promise((res) => {
      const step = () => {
        const k = (performance.now() - t0) / ms;
        lenis.scrollTo(total * Math.min(1, k), { immediate: true });
        if (k < 1) requestAnimationFrame(step); else res();
      };
      step();
    });
    const iv = [...earth.stats.intervals].sort((a, b) => a - b), rm = [...earth.stats.renderMs].sort((a, b) => a - b);
    const q = (a, f) => a[Math.min(a.length - 1, Math.floor(a.length * f))];
    return { frames: iv.length, meanIntervalMs: +(iv.reduce((s, v) => s + v, 0) / iv.length).toFixed(1), p95IntervalMs: +q(iv, 0.95).toFixed(1),
      meanRenderCallMs: +(rm.reduce((s, v) => s + v, 0) / rm.length).toFixed(2), p95RenderCallMs: +q(rm, 0.95).toFixed(2),
      dpr: earth.renderer.getPixelRatio(), size: [innerWidth, innerHeight] };
  };
  window.__goto = (f) => { lenis.scrollTo(f * (document.documentElement.scrollHeight - innerHeight), { immediate: true }); ScrollTrigger.update(); };
  window.__gotoP = (p) => { lenis.scrollTo(p * endPx(), { immediate: true }); ScrollTrigger.update(); };
}
