// Shared site footer. A page opts in by placing <footer class="gs-foot" data-sitefoot> where the footer belongs
// (it may hold plain fallback links for visitors without script); initShell fills it. Pages without the placeholder
// (Ekološka svijest, 404) get no footer. Links point only at pages and anchors that exist.
import "./footer.css";
import type { SectionId } from "./shell";

/** Placeholder address on the reserved example.com domain: replace with the real contact once it exists. */
export const CONTACT_EMAIL = "notsetyet@example.com";
export const CONTACT_NOTE = "kontakt još nije postavljen";

interface FootLink { label: string; href: string }
interface FootCol { id: SectionId; label: string; href: string; links: FootLink[] }

export const FOOT_COLS: FootCol[] = [
  {
    id: "poljoprivreda", label: "Pametna poljoprivreda", href: "/",
    links: [
      { label: "Kako radi", href: "/#kako" },
      { label: "Odluku donosiš ti", href: "/#odluka" },
      { label: "Izbor kulture", href: "/#opcije" },
      { label: "Karta pogodnosti", href: "/poljoprivreda.html" },
    ],
  },
  {
    id: "obavjestenja", label: "Obavještenja", href: "/obavjestenja.html",
    links: [
      { label: "Najnovija upozorenja", href: "/obavjestenja.html#najnovije" },
      { label: "Na e-mail", href: "/obavjestenja.html#email" },
      { label: "Instaliraj aplikaciju", href: "/obavjestenja.html#aplikacija" },
    ],
  },
  {
    id: "solarni", label: "Solarni potencijal", href: "/solarni.html",
    links: [
      { label: "Karta i tri mjesta", href: "/solarni.html#alat" },
      { label: "Sve o odabranim mjestima", href: "/solarni.html#detalji" },
      { label: "Provjera prema <span class=\"gf-nw\">PVGIS-u</span>", href: "/solarni.html#provjera" },
    ],
  },
  {
    id: "ekoloska", label: "Ekološka svijest", href: "/ekoloska.html",
    links: [{ label: "Priča u deset slajdova", href: "/ekoloska.html" }],
  },
  {
    id: "poslovna", label: "Poslovna lokacija", href: "/poslovna.html",
    links: [
      { label: "Karta i tri najbolja mjesta", href: "/poslovna.html#alat" },
      { label: "Šta stoji iza ocjene", href: "/poslovna.html#pl-expl" },
    ],
  },
  {
    id: "voda", label: "Monitoring kvaliteta vode", href: "/voda.html",
    links: [
      { label: "Karta voda", href: "/voda.html#karta" },
      { label: "Jezera", href: "/voda.html?kind=lake" },
      { label: "Rijeke", href: "/voda.html?kind=river" },
      { label: "More", href: "/voda.html?kind=sea" },
      { label: "Šta satelit ne vidi", href: "/voda.html#granice" },
    ],
  },
];

const LEGAL: FootLink[] = [
  { label: "Pitanja", href: "/faq.html" },
  // the general method of the current tool (models, ranking, statistics, sources, limits): racun.html shows one section per
  // segment, chosen by ?s=<segment>; methodHref() fills it in for the active segment (2026-11-11)
  { label: "Način računanja", href: "/racun.html" },
  { label: "Privatnost", href: "/privatnost.html" },
  { label: "Uslovi", href: "/uslovi.html" },
];

const SOURCES =
  "OpenStreetMap, Copernicus DEM, Sentinel-2, ESA WorldCover, GHSL, WorldPop, MONSTAT, WorldClim, ERA5-Land, SoilGrids, FAO ECOCROP, JRC Global Surface Water, ZHMS, JP Morsko dobro, PVGIS, Open-Meteo, EOX";

/** "/" and "/index.html" are the same page; a query or hash on either side is ignored */
export const samePath = (a: string, b: string) => {
  const p = (x: string) => x.replace(/[?#].*$/, "").replace(/index\.html$/, "");
  return p(a) === p(b);
};

/** "Način računanja" of one segment: racun.html opens on that segment's section (no segment: the page's default) */
/** Segments whose method is another segment's: the alerts come from the parcel rules of Pametna poljoprivreda */
const METHOD_OF: Partial<Record<SectionId, SectionId>> = { obavjestenja: "poljoprivreda" };
export const methodHref = (active?: SectionId) => (active ? `/racun.html?s=${METHOD_OF[active] ?? active}` : "/racun.html");

export function footerHtml(active?: SectionId, path = "/"): string {
  const year = new Date().getFullYear();
  const cols = FOOT_COLS.map(
    (c) => `<div class="gf-col${c.id === active ? " on" : ""}">
      <a class="gf-h" href="${c.href}"${c.id === active ? ' aria-current="true"' : ""}>${c.label}</a>
      <ul>${c.links.map((l) => `<li><a href="${l.href}">${l.label}</a></li>`).join("")}</ul>
    </div>`,
  ).join("");
  const legal = LEGAL.map((l) => (l.href === "/racun.html" ? { ...l, href: methodHref(active) } : l)).map(
    (l) => `<a href="${l.href}"${samePath(l.href, path) ? ' aria-current="page"' : ""}>${l.label}</a>`,
  ).join("");
  return `<div class="gf-in">
    <div class="gf-top">
      <div class="gf-brand">
        <a class="gf-mark" href="/">GeoSavjet</a>
        <p>Karte i procjene o Crnoj Gori iz otvorenih podataka, uz jasnu granicu onoga što se odavde ne vidi, a odluku uvijek donosiš ti.</p>
      </div>
      <nav class="gf-cols" aria-label="Alati i dijelovi stranica">${cols}</nav>
    </div>
    <div class="gf-mid">
      <nav class="gf-legal" aria-label="Pomoć i pravne stranice">${legal}</nav>
      <div class="gf-contact">
        <span class="gf-k">Kontakt</span>
        <a class="gf-mail" href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>
        <span class="gf-note">${CONTACT_NOTE}</span>
      </div>
      <a class="gf-up" href="#top" data-gf-top>Na vrh stranice</a>
    </div>
    <div class="gf-low">
      <p class="gf-src"><span>Podaci:</span> ${SOURCES}.</p>
      <p class="gf-copy">&copy; ${year} GeoSavjet. Studentski projekat, besplatan i nekomercijalan.</p>
    </div>
  </div>`;
}

export interface FooterHooks {
  active?: SectionId;
  /** smooth scroll to an element on this page */
  scrollTo(target: HTMLElement): void;
  /** smooth scroll to the very top */
  toTop(): void;
}

/** Fills every footer[data-sitefoot] placeholder on the page; returns the filled footers. */
export function mountFooter(hooks: FooterHooks): HTMLElement[] {
  const slots = Array.from(document.querySelectorAll<HTMLElement>("footer[data-sitefoot]"));
  for (const f of slots) {
    f.classList.add("gs-foot");
    if (!f.id) f.id = "podnozje";
    f.innerHTML = footerHtml(hooks.active, location.pathname);
    f.addEventListener("click", (e) => {
      const a = (e.target as Element).closest<HTMLAnchorElement>("a[href]");
      if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (a.hasAttribute("data-gf-top")) {
        e.preventDefault();
        hooks.toTop();
        document.querySelector<HTMLElement>(".top .mark")?.focus({ preventScroll: true });
        return;
      }
      // a link to an anchor on this same page scrolls there instead of jumping
      const url = new URL(a.href, location.href);
      if (!url.hash || !samePath(url.pathname, location.pathname) || url.search !== location.search) return;
      const el = document.getElementById(decodeURIComponent(url.hash.slice(1)));
      if (!el || el.closest("[hidden]")) return;
      e.preventDefault();
      hooks.scrollTo(el);
    });
  }
  // nothing fixed may sit over the footer (owner, 2026-11-10): while it is on screen <html> carries .foot-in, and footer.css
  // moves the bottom-left GEO launcher out of the way
  if (slots.length && typeof IntersectionObserver === "function") {
    const seen = new Set<Element>();
    const io = new IntersectionObserver((es) => {
      for (const e of es) { if (e.isIntersecting) seen.add(e.target); else seen.delete(e.target); }
      document.documentElement.classList.toggle("foot-in", seen.size > 0);
    });
    slots.forEach((f) => io.observe(f));
  }
  return slots;
}
