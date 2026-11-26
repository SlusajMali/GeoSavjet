// Shared page shell: header band with the five sections, Lenis smooth scroll, reveal on scroll, scroll cue, starfield backdrop.
import "./site.css";
import Lenis from "lenis";
import { initStarfield } from "./starfield";
import { mountFooter } from "./footer";
import { setupGeo } from "./geo-hook";

export type SectionId = "poljoprivreda" | "poslovna" | "solarni" | "voda" | "ekoloska";

/** the "Moja parcela" tab target; poljoprivreda page handles this hash */
export const MY_PARCEL_HASH = "#moja-parcela";
const MY_PARCEL_HREF = `/poljoprivreda.html${MY_PARCEL_HASH}`;

const SECTIONS: { id: SectionId; label: string; href: string }[] = [
  { id: "poljoprivreda", label: "Pametna poljoprivreda", href: "/" },
  { id: "poslovna", label: "Poslovna lokacija", href: "/poslovna.html" },
  { id: "solarni", label: "Solarni potencijal", href: "/solarni.html" },
  { id: "voda", label: "Monitoring kvaliteta vode", href: "/voda.html" },
  { id: "ekoloska", label: "Ekološka svijest", href: "/ekoloska.html" },
];

/** Segments still shown as a demo: they get a small "demo" marker in the nav and next to the page title. */
export const DEMO_SECTIONS: readonly SectionId[] = ["poslovna", "voda"];
const DEMO_NOTE = "Demo: prikaz s trenutnim podacima, nije osnova za stvarnu odluku";
const demoTag = () => `<sup class="demo" title="${DEMO_NOTE}" aria-label="${DEMO_NOTE}">demo</sup>`;

export interface ShellOptions {
  /** omit on pages that belong to no section (legal pages, 404) */
  active?: SectionId;
  /** show the black option band at once (tool pages); the landing page toggles it itself */
  locked?: boolean;
  /** draw the starfield backdrop (default true); pass false when the page has its own canvas */
  starfield?: boolean;
  /** show the "Skrolujte dolje" cue at the top of the page */
  cue?: boolean;
  /** fill the footer[data-sitefoot] placeholder with the shared footer (default true; pages without the placeholder get none) */
  footer?: boolean;
  /** GEO Savjetnik panel (default on, with the corner launcher); false = none, { launcher: false } = panel only */
  geo?: false | { launcher?: boolean | "phone" };
}

export interface Shell {
  header: HTMLElement;
  lenis: Lenis | null;
  setLocked(on: boolean): void;
  scrollTo(target: string | HTMLElement): void;
  /** call after adding [data-io] elements dynamically */
  watch(root?: ParentNode): void;
}

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The wordmark face (Unbounded 600, only the nine letters of "GeoSavjet"). index.html and poljoprivreda.html link it in <head>; other pages get it here. */
const MARK_FONT = "https://fonts.googleapis.com/css2?family=Unbounded:wght@600&text=GeoSavjet&display=swap";
function loadMarkFont(): void {
  if (document.querySelector(`link[href="${MARK_FONT}"]`)) return;
  const l = document.createElement("link");
  l.rel = "stylesheet";
  l.href = MARK_FONT;
  document.head.append(l);
}

export function initShell(opts: ShellOptions): Shell {
  loadMarkFont();
  const header = document.createElement("header");
  header.className = "top" + (opts.locked ? " locked" : "");
  header.id = "top";
  header.innerHTML = `<div class="bg"></div>
    <div class="r1"><a class="mark" href="/">GeoSavjet</a><nav class="lk" aria-label="Brzi linkovi"><a href="/#kako">Kako radi</a><a href="/#opcije">Funkcionalnosti</a></nav></div>
    <nav class="opts" aria-label="Glavna navigacija"><i class="pill" aria-hidden="true"></i>${SECTIONS.map(
      (s) => {
        const demo = DEMO_SECTIONS.includes(s.id);
        const cls = [s.id === opts.active ? "on" : "", demo ? "has-demo" : ""].filter(Boolean).join(" ");
        const link = `<a href="${s.href}"${cls ? ` class="${cls}"` : ""}${s.id === opts.active ? ' aria-current="page"' : ""}>${s.label}${demo ? demoTag() : ""}</a>`;
        // "Moja parcela" is its own tab right after Pametna poljoprivreda; main.ts on /poljoprivreda.html opens it in place (saved parcel or the crop choice)
        return s.id === "poljoprivreda" ? link + `<a class="mp-tab" href="${MY_PARCEL_HREF}">Moja parcela</a>` : link;
      },
    ).join("")}</nav>`;
  document.body.prepend(header);
  if (opts.active && DEMO_SECTIONS.includes(opts.active)) document.querySelector("main h1, h1")?.insertAdjacentHTML("beforeend", demoTag());
  initPill(header.querySelector<HTMLElement>(".opts")!);

  if (opts.starfield !== false) {
    const c = document.createElement("canvas");
    c.id = "backdrop";
    c.setAttribute("aria-hidden", "true");
    document.body.prepend(c);
    initStarfield(c);
  }

  let lenis: Lenis | null = null;
  if (!reduced()) {
    lenis = new Lenis({ duration: 1.15, smoothWheel: true });
    const raf = (t: number) => {
      lenis!.raf(t);
      requestAnimationFrame(raf);
    };
    requestAnimationFrame(raf);
  }

  // while the page scrolls under a still pointer, hover effects rest (site.css .is-scrolling): tiles would otherwise pop and drop one after
  // the other as they pass the cursor. Hover returns about 140 ms after the last scroll event.
  let rest = 0;
  addEventListener("scroll", () => {
    document.documentElement.classList.add("is-scrolling");
    clearTimeout(rest);
    rest = window.setTimeout(() => document.documentElement.classList.remove("is-scrolling"), 140);
  }, { passive: true });

  const scrollTo = (target: string | HTMLElement) => {
    const el = typeof target === "string" ? document.querySelector<HTMLElement>(target) : target;
    if (!el) return;
    if (lenis) lenis.scrollTo(el, { duration: 1.6, easing: (x: number) => 1 - Math.pow(1 - x, 4) });
    else el.scrollIntoView({ behavior: reduced() ? "auto" : "smooth" });
  };
  // in-page links scroll smoothly. Links marked [data-go] are left to their page: the landing's "Počni" and "Izaberi kulturu" play a
  // press first (ui/press.ts) and scroll afterwards. This handler runs before the page's own (it is bound first), so taking those
  // links here called preventDefault, the page saw defaultPrevented, skipped the press and the scroll started at once (2026-11-09).
  document.querySelectorAll<HTMLAnchorElement>('a[href^="#"]:not([data-go])').forEach((a) =>
    a.addEventListener("click", (e) => {
      const el = document.querySelector(a.getAttribute("href")!);
      if (el) {
        e.preventDefault();
        scrollTo(el as HTMLElement);
      }
    }),
  );

  if (opts.footer !== false) {
    mountFooter({
      active: opts.active,
      scrollTo,
      toTop: () => {
        if (lenis) lenis.scrollTo(0, { duration: 1.6, easing: (x: number) => 1 - Math.pow(1 - x, 4) });
        else window.scrollTo({ top: 0, behavior: reduced() ? "auto" : "smooth" });
      },
    });
  }

  // reveal on scroll: any [data-io] gets .in when it enters the viewport
  const io = new IntersectionObserver(
    (es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }),
    { threshold: 0.2, rootMargin: "0px 0px -8% 0px" },
  );
  const watch = (root: ParentNode = document) => root.querySelectorAll("[data-io]").forEach((el) => io.observe(el));
  watch();

  if (opts.cue) {
    const cue = document.createElement("div");
    cue.className = "cue";
    cue.setAttribute("aria-hidden", "true");
    cue.innerHTML = `<span>Skrolujte dolje</span><svg viewBox="0 0 18 26" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="square"><path d="M9 2v21M2.5 16.5L9 23l6.5-6.5"/></svg>`;
    document.body.append(cue);
    const upd = () => cue.classList.toggle("off", scrollY > 24);
    addEventListener("scroll", upd, { passive: true });
    upd();
  }

  if (opts.geo !== false) setupGeo({ section: opts.active ?? "opste", launcher: opts.geo ? opts.geo.launcher ?? true : true, lenis });

  return { header, lenis, setLocked: (on) => header.classList.toggle("locked", on), scrollTo, watch };
}

/**
 * The soft blue pill behind the active section link. Clicking another link makes the pill travel to it on a springy,
 * slightly jiggly motion (a damped spring on position and width, with a little squash from the speed) and only then
 * the page changes, so the same pill is already under the right link on the next page.
 */
function initPill(nav: HTMLElement) {
  const pill = nav.querySelector<HTMLElement>(".pill")!;
  const links = Array.from(nav.querySelectorAll<HTMLAnchorElement>("a:not(.mp-tab)")); // the Moja parcela tab never carries the pill
  const active = links.findIndex((a) => a.classList.contains("on"));
  if (active < 0) { pill.style.display = "none"; return; }
  const rect = (i: number) => ({ x: links[i].offsetLeft, w: links[i].offsetWidth });
  let x = 0, w = 0, vx = 0, vw = 0, tx = 0, tw = 0, raf = 0, last = 0;
  const draw = () => {
    const sq = Math.min(Math.abs(vx) / 2600, 0.3);
    pill.style.transform = `translate3d(${x.toFixed(2)}px,0,0) scale(${((w / 100) * (1 + sq)).toFixed(4)},${(1 - sq * 0.45).toFixed(4)})`;
  };
  const snap = (i: number) => { cancelAnimationFrame(raf); raf = 0; const r = rect(i); x = tx = r.x; w = tw = r.w; vx = vw = 0; draw(); };
  const step = (now: number) => {
    const dt = Math.min(0.032, (now - last) / 1000 || 0.016); last = now;
    // damped spring, stiffness 330 and damping 15 (ratio about 0.41): one clear overshoot and a small wobble
    vx += ((tx - x) * 330 - vx * 15) * dt; x += vx * dt;
    vw += ((tw - w) * 330 - vw * 15) * dt; w += vw * dt;
    draw();
    if (Math.abs(tx - x) < 0.2 && Math.abs(tw - w) < 0.2 && Math.abs(vx) < 4 && Math.abs(vw) < 4) { x = tx; w = tw; vx = vw = 0; draw(); raf = 0; return; }
    raf = requestAnimationFrame(step);
  };
  const travel = (i: number) => {
    const r = rect(i); tx = r.x; tw = r.w; last = performance.now();
    if (!raf) raf = requestAnimationFrame(step);
  };
  snap(active);
  pill.classList.add("on");
  // narrow screens scroll the link row: bring the active link into view (no smooth scroll, it is just the start position)
  if (nav.scrollWidth > nav.clientWidth) nav.scrollLeft = Math.max(0, links[active].offsetLeft - 24);
  addEventListener("resize", () => { if (!raf) snap(active); });
  addEventListener("pageshow", () => snap(active));
  document.fonts?.ready.then(() => { if (!raf) snap(active); });
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  links.forEach((a, i) =>
    a.addEventListener("click", (e) => {
      if (i === active || reduced || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      travel(i);
      setTimeout(() => { location.href = a.href; }, 330);
    }),
  );
}
