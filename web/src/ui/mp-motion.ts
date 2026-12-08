// Moja parcela motion: scroll-reveal of the text inside the glass panels and the step nav. Only opacity and transform move;
// the panels themselves (blur, border) never do. Nothing here touches the DOM at import time.
import type { Shell } from "../site/shell";
import { prefersReducedMotion } from "./dom";

export type Reveal = "in" | "out";

/** Hysteresis: in at 15 % visible, out below 10 %; with reduced motion the text never goes back out. */
export function revealNext(prev: Reveal, ratio: number, reduced: boolean): Reveal {
  if (ratio >= 0.15) return "in";
  return reduced || ratio >= 0.1 ? prev : "out";
}

const isGlass = (n: Node): n is HTMLElement => n instanceof HTMLElement && n.classList.contains("mp-glass");

/**
 * One IntersectionObserver for every glass panel inside a .mp-step; the state sits in data-rv on the panel and CSS does the rest.
 * A MutationObserver on the steps catches repainted panels and hands them the old panel's state, so a rerender (Zalio sam, undo) does not replay the entrance.
 * The hidden start state exists only under .js-reveal, which is added here.
 */
export function watchReveal(root: HTMLElement): () => void {
  if (typeof IntersectionObserver === "undefined") return () => {};
  const io = new IntersectionObserver((entries) => {
    const reduced = prefersReducedMotion();
    for (const e of entries) {
      const el = e.target as HTMLElement, cur = el.dataset.rv as Reveal | undefined;
      const next = revealNext(cur ?? "out", e.intersectionRatio, reduced);
      if (next === cur || (!cur && next === "out")) continue;
      if (next === "in" && cur === "out") { el.dataset.rv = "reset"; void el.offsetWidth; } // restart the rise from 24 px below, not from the exit offset
      el.dataset.rv = next;
    }
  }, { threshold: [0, 0.1, 0.15] });
  const steps = Array.from(root.querySelectorAll<HTMLElement>(".mp-step"));
  const mo = new MutationObserver((records) => {
    for (const r of records) {
      const gone = Array.from(r.removedNodes).filter(isGlass), added = Array.from(r.addedNodes).filter(isGlass);
      gone.forEach((el) => io.unobserve(el));
      added.forEach((el, i) => { const old = gone[i]?.dataset.rv; if (old && old !== "reset") el.dataset.rv = old; io.observe(el); });
    }
  });
  steps.forEach((s) => {
    mo.observe(s, { childList: true });
    s.querySelectorAll(":scope > .mp-glass").forEach((el) => io.observe(el));
  });
  root.classList.add("js-reveal");
  return () => { io.disconnect(); mo.disconnect(); root.classList.remove("js-reveal"); };
}

/** cubic-bezier(x1, y1, x2, y2) as a function for Lenis, found by bisection on x. */
function bezier(x1: number, y1: number, x2: number, y2: number) {
  const at = (a: number, b: number, t: number) => 3 * a * (1 - t) ** 2 * t + 3 * b * (1 - t) * t * t + t ** 3;
  return (x: number) => {
    let lo = 0, hi = 1, t = x;
    for (let i = 0; i < 20; i++) { t = (lo + hi) / 2; if (at(x1, x2, t) < x) lo = t; else hi = t; }
    return at(y1, y2, t);
  };
}
const NAV_EASE = bezier(0.77, 0, 0.175, 1);

/**
 * Step nav: click scrolls (640 ms, the site nav curve), one melon underline slides to the active link, the active link follows the scroll.
 * Active step = the one under a thin line 24 px below the band. The nav stays in the page flow (owner, 2026-12-03: it does not travel with the scroll).
 * Only .mp-step elements follow the scroll; a target that is not one would be marked on click.
 * shortcut: the band height is read once per bind, so a changed --band-h needs a reopen.
 */
export function bindStepNav(nav: HTMLElement, steps: HTMLElement[], shell: Shell): () => void {
  const links = Array.from(nav.querySelectorAll<HTMLAnchorElement>("a"));
  const target = (a: HTMLAnchorElement) => steps.find((s) => `#${s.id}` === a.getAttribute("href"));
  const band = parseFloat(getComputedStyle(nav.closest(".mp") ?? nav).getPropertyValue("--band-h")) || 90;
  const ul = document.createElement("span");
  ul.className = "mp-nav-ul";
  ul.setAttribute("aria-hidden", "true");
  nav.append(ul);

  let on = 0;
  const place = (animate: boolean) => {
    const a = links[on];
    ul.style.transition = animate ? "" : "none";
    ul.style.transform = `translate(${a.offsetLeft}px,${a.offsetTop + a.offsetHeight - 2}px) scaleX(${a.offsetWidth})`;
  };
  const mark = (i: number) => {
    on = i;
    links.forEach((a, j) => (j === i ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current")));
    place(true);
  };

  const clicks = links.map((a) => {
    const fn = (e: MouseEvent) => {
      const el = target(a);
      if (!el) return;
      e.preventDefault();
      if (!el.classList.contains("mp-step")) mark(links.indexOf(a));
      const offset = -(band + 16);
      if (shell.lenis) shell.lenis.scrollTo(el, prefersReducedMotion() ? { offset, immediate: true } : { offset, duration: 0.64, easing: NAV_EASE });
      else window.scrollTo({ top: el.getBoundingClientRect().top + scrollY + offset, behavior: "auto" }); // Lenis is absent only under reduced motion
    };
    a.addEventListener("click", fn);
    return fn;
  });

  const line = Math.round(band + 24);
  const seen = new Set<number>();
  // a short last step (Sezona without an outline) never reaches the line on a tall screen: the page end marks it
  let end = false;
  const pick = () => {
    if (end) mark(links.length - 1);
    else if (seen.size) mark(Math.max(...seen));
    else if (steps[0] && steps[0].getBoundingClientRect().top > line) mark(0); // back above the first step
  };
  const onScroll = () => {
    const e = scrollY > 0 && scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
    if (e !== end) { end = e; pick(); }
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  let follow: IntersectionObserver;
  // the rootMargin carries the viewport height, so the observer is rebuilt when the height changes
  const watch = () => {
    follow?.disconnect();
    seen.clear();
    follow = new IntersectionObserver((entries) => {
      for (const e of entries) {
        const i = links.findIndex((a) => target(a) === e.target);
        if (i < 0) continue; // a step without a nav link (#mp-granica) keeps the last mark
        if (e.isIntersecting) seen.add(i); else seen.delete(i);
      }
      pick();
    }, { rootMargin: `-${line}px 0px -${Math.max(0, innerHeight - line - 2)}px 0px` });
    steps.filter((s) => s.classList.contains("mp-step")).forEach((s) => follow.observe(s));
  };
  let vh = innerHeight;
  const onResize = () => { if (innerHeight !== vh) { vh = innerHeight; watch(); } };
  window.addEventListener("resize", onResize);
  watch();

  const ro = new ResizeObserver(() => place(false));
  ro.observe(nav);
  mark(on);
  place(false);

  return () => {
    links.forEach((a, i) => a.removeEventListener("click", clicks[i]));
    window.removeEventListener("resize", onResize);
    window.removeEventListener("scroll", onScroll);
    follow.disconnect(); ro.disconnect();
    ul.remove();
  };
}
