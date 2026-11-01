// Shared page shell: header band with the five sections, Lenis smooth scroll, reveal on scroll, scroll cue, starfield backdrop.
import "./site.css";
import Lenis from "lenis";
import { initStarfield } from "./starfield";

export type SectionId = "poljoprivreda" | "poslovna" | "solarni" | "voda" | "ekoloska";

const SECTIONS: { id: SectionId; label: string; href: string }[] = [
  { id: "poljoprivreda", label: "Pametna poljoprivreda", href: "/" },
  { id: "poslovna", label: "Poslovna lokacija", href: "/poslovna.html" },
  { id: "solarni", label: "Solarni potencijal", href: "/solarni.html" },
  { id: "voda", label: "Monitoring kvaliteta vode", href: "/voda.html" },
  { id: "ekoloska", label: "Ekološka svijest", href: "/ekoloska.html" },
];

export interface ShellOptions {
  active: SectionId;
  /** show the black option band at once (tool pages); the landing page toggles it itself */
  locked?: boolean;
  /** draw the starfield backdrop (default true); pass false when the page has its own canvas */
  starfield?: boolean;
  /** show the "Skrolujte dolje" cue at the top of the page */
  cue?: boolean;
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

export function initShell(opts: ShellOptions): Shell {
  const header = document.createElement("header");
  header.className = "top" + (opts.locked ? " locked" : "");
  header.id = "top";
  header.innerHTML = `<div class="bg"></div>
    <div class="r1"><a class="mark" href="/">GeoSavjet</a><nav class="lk" aria-label="Brzi linkovi"><a href="/#kako">Kako radi</a><a href="/#opcije">Funkcionalnosti</a></nav></div>
    <nav class="opts" aria-label="Glavna navigacija">${SECTIONS.map(
      (s) => `<a href="${s.href}"${s.id === opts.active ? ' class="on" aria-current="page"' : ""}>${s.label}</a>`,
    ).join("")}</nav>`;
  document.body.prepend(header);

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

  const scrollTo = (target: string | HTMLElement) => {
    const el = typeof target === "string" ? document.querySelector<HTMLElement>(target) : target;
    if (!el) return;
    if (lenis) lenis.scrollTo(el, { duration: 1.6, easing: (x: number) => 1 - Math.pow(1 - x, 4) });
    else el.scrollIntoView({ behavior: reduced() ? "auto" : "smooth" });
  };
  document.querySelectorAll<HTMLAnchorElement>('a[href^="#"]').forEach((a) =>
    a.addEventListener("click", (e) => {
      const el = document.querySelector(a.getAttribute("href")!);
      if (el) {
        e.preventDefault();
        scrollTo(el as HTMLElement);
      }
    }),
  );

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

  return { header, lenis, setLocked: (on) => header.classList.toggle("locked", on), scrollTo, watch };
}
