// Shared page shell: header band with the five sections, Lenis smooth scroll, reveal on scroll, scroll cue, starfield backdrop.
import "./site.css";
import Lenis from "lenis";
import { initStarfield } from "./starfield";
import { mountFooter, methodHref } from "./footer";
import { mountFunkcije } from "./funkcije";
import { setupGeo } from "./geo-hook";
import { browserStorage } from "../agent/history";
import { parcelStore } from "../data/parcels";
import { readInbox } from "../pwa/inbox";

export type SectionId = "poljoprivreda" | "obavjestenja" | "poslovna" | "solarni" | "voda" | "ekoloska";

/** the "Moja parcela" tab target; poljoprivreda page handles this hash */
export const MY_PARCEL_HASH = "#moja-parcela";
const MY_PARCEL_HREF = `/poljoprivreda.html${MY_PARCEL_HASH}`;

/** Main row, in this order (mockup v2, owner-approved 2026-12-02); Moja parcela is inserted right after Pametna poljoprivreda. */
const SECTIONS: { id: SectionId; label: string; href: string }[] = [
  { id: "poljoprivreda", label: "Pametna poljoprivreda", href: "/" },
  { id: "obavjestenja", label: "Obavještenja", href: "/obavjestenja.html" },
  { id: "solarni", label: "Solarni potencijal", href: "/solarni.html" },
  { id: "ekoloska", label: "Ekološka svijest", href: "/ekoloska.html" },
];
/** Segments still shown as a demo: they live in the "Demo" drop-down, each with a small "demo" tag, and the tag sits next to the page title. */
const DEMO_LINKS: { id: SectionId; label: string; href: string }[] = [
  { id: "poslovna", label: "Poslovna lokacija", href: "/poslovna.html" },
  { id: "voda", label: "Monitoring kvaliteta vode", href: "/voda.html" },
];
export const DEMO_SECTIONS: readonly SectionId[] = DEMO_LINKS.map((d) => d.id);
/** Page names for the Funkcije menu, and each page's own accent colour from its CSS (the box around the part on screen). */
const PAGE_NAME: Record<SectionId, string> = Object.fromEntries([...SECTIONS, ...DEMO_LINKS].map((s) => [s.id, s.label])) as Record<SectionId, string>;
const ACCENT: Record<SectionId, string> = {
  poljoprivreda: "var(--green)", // the green of the Moja parcela tab and of the agri choices
  obavjestenja: "var(--melon)", // .ob-h headings (obavjestenja.css)
  solarni: "#E8A6A2", // --rose of .rc, the --line of .sol (roofcalc.css, solarni.css)
  ekoloska: "var(--green)",
  poslovna: "var(--melon)", // "orange only for the key action and the selected state" (poslovna.css)
  voda: "#0099FF", // --w-light of .voda-page (voda.css)
};
const DEMO_NOTE = "Demo: prikaz s trenutnim podacima, nije osnova za stvarnu odluku";
const demoTag = () => `<sup class="demo" title="${DEMO_NOTE}" aria-label="${DEMO_NOTE}">demo</sup>`;
const DEMO_MENU_TAG = `<span class="demo" aria-label="demo">demo</span>`;

/** Alerts still ahead for the parcels saved in this browser (the inbox of src/pwa/inbox.ts); 0 when there is no storage. */
export function inboxCount(): number {
  const storage = browserStorage();
  if (!storage) return 0;
  try {
    return readInbox(storage, parcelStore(storage).list()).reduce((n, i) => n + i.alerts.length, 0);
  } catch {
    return 0;
  }
}
export const alertWord = (n: number) => (n % 10 === 1 && n % 100 !== 11 ? "upozorenje" : "upozorenja");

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
  const n = inboxCount();
  const cur = (id: SectionId) => (id === opts.active ? ' aria-current="page"' : "");
  const link = (s: { id: SectionId; label: string; href: string }, cls: string[] = []) => {
    const c = [...cls, s.id === opts.active ? "on" : ""].filter(Boolean).join(" ");
    const extra = s.id === "obavjestenja" && n > 0 ? `<b class="cnt" aria-hidden="true">${n > 99 ? "99+" : n}</b><span class="sr">, ${n} ${alertWord(n)}</span>` : "";
    return `<a href="${s.href}"${c ? ` class="${c}"` : ""}${cur(s.id)}>${s.label}${extra}</a>`;
  };
  const demoOn = !!opts.active && DEMO_SECTIONS.includes(opts.active);
  header.innerHTML = `<div class="bg"></div>
    <div class="r1"><a class="mark" href="/">GeoSavjet</a><nav class="lk" aria-label="Brzi linkovi"><a href="/#kako">Kako radi</a><a href="/#opcije">Funkcionalnosti</a></nav></div>
    <nav class="row" aria-label="Glavna navigacija"><div class="opts"><i class="pill" aria-hidden="true"></i>${SECTIONS.map(
      // "Moja parcela" is its own tab right after Pametna poljoprivreda; main.ts on /poljoprivreda.html opens it in place (saved parcel or the crop choice)
      (s) => (s.id === "poljoprivreda" ? link(s) + `<a class="mp-tab" href="${MY_PARCEL_HREF}">Moja parcela</a>` : link(s, s.id === "obavjestenja" ? ["ob"] : [])),
    ).join("")}</div>
      <button type="button" class="dm-btn${demoOn ? " on" : ""}" id="dm-btn" aria-expanded="false" aria-controls="dm">Demo<svg viewBox="0 0 11 7" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M1 1l4.5 4.5L10 1"/></svg></button>
      <ul class="dm" id="dm" aria-label="Demo djelovi">${DEMO_LINKS.map((d) => `<li>${link(d).replace("</a>", `${DEMO_MENU_TAG}</a>`)}</li>`).join("")}<li class="dm-n">Prikaz s trenutnim podacima, nije osnova za stvarnu odluku.</li></ul></nav>`;
  document.body.prepend(header);
  if (demoOn) document.querySelector("main h1, h1")?.insertAdjacentHTML("beforeend", demoTag());
  initPill(header.querySelector<HTMLElement>(".opts")!);
  initDemoMenu(header);

  if (opts.starfield !== false) {
    const c = document.createElement("canvas");
    c.id = "backdrop";
    c.setAttribute("aria-hidden", "true");
    document.body.prepend(c);
    initStarfield(c);
  }

  // Phones and tablets: the band (main navigation + Funkcije) stays pinned at the top, so there is always a way out (owner, 2026-12-04).
  const pin = matchMedia("(hover: none), (pointer: coarse), (width <= 900px)");
  const setPin = () => header.classList.toggle("band-pin", pin.matches);
  setPin();
  pin.addEventListener("change", setPin);

  // Lenis eases the mouse wheel only. Touch-first devices scroll natively: Lenis listens to touchmove with passive:false and cancels
  // every swipe while it is stopped (GEO chat, the cloud curtain), which froze pages on a phone while taps still worked (2026-12-04).
  // On touch laptops it ignores touch events, so a swipe is never cancelled there either.
  let lenis: Lenis | null = null;
  if (!reduced() && !matchMedia("(hover: none), (pointer: coarse)").matches) {
    lenis = new Lenis({ duration: 1.15, smoothWheel: true, virtualScroll: (d) => !d.event.type.startsWith("touch") });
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

  // the Funkcije side menu: parts of this page, the quick links and the other tools (task 20)
  mountFunkcije(header, {
    // on /poljoprivreda.html the Moja parcela section opens in place: the menu then names it
    page: () => (document.getElementById("parcela")?.hidden === false ? "Moja parcela" : opts.active ? PAGE_NAME[opts.active] : document.querySelector("h1")?.textContent?.trim() || "GeoSavjet"),
    accent: opts.active ? ACCENT[opts.active] : "var(--blue)",
    storage: browserStorage(),
    scrollToY: (y) => {
      if (lenis) lenis.scrollTo(y, { duration: 1.6, easing: (x: number) => 1 - Math.pow(1 - x, 4) });
      else window.scrollTo({ top: y, behavior: reduced() ? "auto" : "smooth" });
    },
    quick: [
      { label: "Pomoć", href: "/faq.html", current: location.pathname === "/faq.html" },
      { label: "Sve funkcije", href: "/#opcije" },
      { label: "Kako znamo", href: methodHref(opts.active) },
      { label: "Obavještenja", href: "/obavjestenja.html", count: n, current: opts.active === "obavjestenja" },
    ],
    tools: [...SECTIONS, ...DEMO_LINKS].filter((s) => s.id !== "obavjestenja").flatMap((s) => {
      const t = { label: s.label, href: s.href, current: s.id === opts.active };
      return s.id === "poljoprivreda" ? [t, { label: "Moja parcela", href: MY_PARCEL_HREF }] : [t];
    }),
  });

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

  if (opts.geo !== false) setupGeo({ section: opts.active === "obavjestenja" ? "poljoprivreda" : opts.active ?? "opste", launcher: opts.geo ? opts.geo.launcher ?? true : true, lenis });

  return { header, lenis, setLocked: (on) => header.classList.toggle("locked", on), scrollTo, watch };
}

/**
 * The "Demo" drop-down: a disclosure button and a plain list of links (no ARIA menu roles). Enter, space and click toggle it;
 * arrow down opens it on the first link; arrows, Home and End move inside; Escape closes and returns to the button; a tap or
 * focus anywhere else closes it. A keyboard open or close skips the motion.
 */
function initDemoMenu(header: HTMLElement) {
  const btn = header.querySelector<HTMLButtonElement>("#dm-btn")!, menu = header.querySelector<HTMLElement>("#dm")!;
  const items = Array.from(menu.querySelectorAll<HTMLAnchorElement>("a"));
  const isOpen = () => btn.getAttribute("aria-expanded") === "true";
  const place = () => {
    // desktop: under the button; narrow screens pin it to the right edge in CSS
    menu.style.left = matchMedia("(width <= 900px)").matches ? "" : `${btn.offsetLeft}px`;
  };
  const open = (on: boolean, kb = false) => {
    menu.classList.toggle("kb", kb);
    btn.setAttribute("aria-expanded", String(on));
    if (on) place();
    menu.classList.toggle("open", on);
  };
  btn.addEventListener("click", (e) => open(!isOpen(), e.detail === 0));
  btn.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowDown") return;
    e.preventDefault();
    open(true, true);
    items[0]?.focus();
  });
  menu.addEventListener("keydown", (e) => {
    const i = items.indexOf(document.activeElement as HTMLAnchorElement);
    const to = ({ ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: items.length - 1 } as Record<string, number>)[e.key];
    if (to === undefined) return;
    e.preventDefault();
    if (to < 0) btn.focus();
    else items[Math.min(to, items.length - 1)].focus();
  });
  addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !isOpen()) return;
    const inside = header.contains(document.activeElement);
    open(false, true);
    if (inside) btn.focus();
  });
  addEventListener("pointerdown", (e) => { if (isOpen() && !(e.target as Element).closest?.(".dm,.dm-btn")) open(false); });
  header.querySelector(".row")!.addEventListener("focusout", (e) => {
    const to = (e as FocusEvent).relatedTarget as Element | null;
    if (isOpen() && to && !to.closest(".dm,.dm-btn")) open(false, true);
  });
  addEventListener("resize", () => { if (isOpen()) place(); });
  // on the landing page the band fades out (not locked) or slides away (nav-hide): its menu closes with it
  new MutationObserver(() => { if (isOpen() && (!header.classList.contains("locked") || header.classList.contains("nav-hide"))) open(false, true); })
    .observe(header, { attributes: true, attributeFilter: ["class"] });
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
