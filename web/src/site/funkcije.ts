// "Funkcije" side menu (task 20, owner decisions 2026-12-03): a three-line button under the main navigation, in the normal flow of the
// page, opens a drawer from the left with the real parts of the page that is open (read from the DOM at open time, so it follows content
// that appears later, Moja parcela included), the part on screen marked with a small box in the page's own colour, "Nastavi gdje ste
// stali" from this browser, and at the bottom the quick links and the other tools of the site.
import "./funkcije.css";
import { samePath } from "./footer";
import type { KeyValue } from "../agent/history";

/** One candidate read from the page: a section or a heading, in document order. */
export interface RawNode {
  key: number;
  kind: "section" | "heading";
  label: string;
  /** key of the nearest section candidate around it, null at the top */
  parent: number | null;
  /** for a heading that names a section (aria-labelledby or its first heading): that section's key */
  labels: number | null;
}
export interface ListItem { key: number; label: string; level: number }

export const MAX_ITEMS = 40;

/** Turns the candidates into the menu: sections with a name, headings that do not just repeat their section, indented by nesting (0 to 2). */
export function buildList(nodes: RawNode[]): ListItem[] {
  const byKey = new Map(nodes.map((n) => [n.key, n]));
  const kept = new Set<number>();
  for (const n of nodes) if (n.kind === "section" && n.label) kept.add(n.key);
  const depth = (k: number | null): number => {
    let d = 0;
    for (let p = k; p !== null; p = byKey.get(p)?.parent ?? null) if (kept.has(p)) d++;
    return d;
  };
  const out: ListItem[] = [];
  for (const n of nodes) {
    if (!n.label) continue;
    if (n.kind === "heading" && n.labels !== null && kept.has(n.labels)) continue;
    if (n.kind === "section" && !kept.has(n.key)) continue;
    if (out.length && out[out.length - 1].label === n.label) continue;
    out.push({ key: n.key, label: n.label, level: Math.min(2, depth(n.parent)) });
    if (out.length === MAX_ITEMS) break;
  }
  // a list that starts deeper than its first level reads as broken: lift everything so the shallowest item sits at 0
  const min = Math.min(...out.map((i) => i.level));
  return out.map((i) => ({ ...i, level: i.level - min }));
}

/** A stable id from a label (same text, same id on every visit): "fm-" + ascii slug, made unique against the ids already on the page. */
export function slugId(label: string, taken: Set<string>): string {
  const base =
    "fm-" +
    (label
      .toLowerCase()
      .replace(/đ/g, "dj")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48)
      .replace(/-+$/, "") || "dio");
  let id = base;
  for (let i = 2; taken.has(id); i++) id = `${base}-${i}`;
  taken.add(id);
  return id;
}

/** Scroll-spy: the last part whose top has passed 32% of the screen; the first one before any has. -1 for an empty list. */
export function currentIndex(tops: number[], viewH: number): number {
  if (!tops.length) return -1;
  let cur = 0;
  tops.forEach((t, i) => { if (t <= viewH * 0.32) cur = i; });
  return cur;
}

/**
 * Tree connectors for the list: for each row, whether it is the last child of its parent (its elbow line stops at the row's middle)
 * and which shallower levels still have a sibling further down (their vertical line runs straight through this row).
 */
export function treeMarks(levels: number[]): { last: boolean; pass: number[] }[] {
  const continues = (from: number, depth: number) => {
    for (let j = from + 1; j < levels.length; j++) {
      if (levels[j] < depth) return false;
      if (levels[j] === depth) return true;
    }
    return false;
  };
  return levels.map((l, i) => ({
    last: l > 0 && !continues(i, l),
    pass: Array.from({ length: Math.max(0, l - 1) }, (_, k) => k + 1).filter((d) => continues(i, d)),
  }));
}

/** "Gdje sam stao": the last part chosen from this menu, on any page of the site. */
export interface LastSpot { path: string; id: string; label: string; page: string }
export const LAST_KEY = "geosavjet.funkcije.last";

export function readLast(storage: KeyValue | null): LastSpot | null {
  if (!storage) return null;
  try {
    const v = JSON.parse(storage.getItem(LAST_KEY) ?? "null");
    if (!v || typeof v !== "object") return null;
    const { path, id, label, page } = v as Record<string, unknown>;
    if (typeof path !== "string" || !/^\/[\w./-]*$/.test(path)) return null;
    if (typeof id !== "string" || !/^[\w-]{1,80}$/.test(id)) return null;
    if (typeof label !== "string" || !label.trim() || typeof page !== "string") return null;
    return { path, id, label: label.slice(0, 160), page: page.slice(0, 80) };
  } catch {
    return null;
  }
}

export function writeLast(storage: KeyValue | null, spot: LastSpot): void {
  try {
    storage?.setItem(LAST_KEY, JSON.stringify(spot));
  } catch {
    /* storage full or blocked: the menu simply forgets */
  }
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export interface FmLink { label: string; href: string; count?: number; current?: boolean }
export interface FunkcijeOptions {
  /** page name shown under the title, e.g. "Solarni potencijal"; a function when the page changes in place (Moja parcela) */
  page: string | (() => string);
  /** the page's own accent colour (a token or a colour from its CSS) for the box around the current part */
  accent: string;
  quick: FmLink[];
  tools: FmLink[];
  storage: KeyValue | null;
  /** smooth scroll of the page to a y position */
  scrollToY(y: number): void;
}

const LINES = `<svg viewBox="0 0 18 14" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M1 2h16M1 7h16M1 12h16"/></svg>`;
const CROSS = `<svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M2 2l14 14M16 2L2 16"/></svg>`;
const SKIP = 'header.top,footer,.fm,[hidden],[inert],[aria-hidden="true"],dialog,[role="dialog"],[role="alertdialog"],.sr';

/** The slice of a DOM node ownText reads; real nodes fit it, and so do plain objects in tests. */
export interface TextNodeLike {
  nodeType: number;
  nodeValue: string | null;
  tagName?: string;
  className?: unknown;
  getAttribute?(name: string): string | null;
  childNodes: ArrayLike<TextNodeLike>;
}
/** Things set inside a heading that are not its name: chips, badges, demo marks, notes, rank numbers, sources. */
const NOTE_TAGS = new Set(["SUP", "SUB", "SMALL", "SVG", "IMG"]);
const NOTE_CLASS = /(^|\s)(chip|badge|tag|pill|note|demo|tmp|mono|rk|sr|count|sm)(\s|$)/;

/**
 * The heading's own words: text nodes and wrappers, skipping notes, hidden and screen-reader-only parts.
 * Lines and words set in separate elements (<br>, a <span> per line or per word) come out with a space between them;
 * `inline(el)` says an element runs on inside a word (a coloured word, "radi <span>najviše</span>?"), so no space is added.
 */
export function ownText(n: TextNodeLike, inline: (el: TextNodeLike) => boolean = () => false): string {
  const walk = (x: TextNodeLike): string => {
    if (x.nodeType === 3) return x.nodeValue ?? "";
    if (x.nodeType !== 1) return "";
    const tag = (x.tagName ?? "").toUpperCase();
    if (tag === "BR") return " ";
    const cls = typeof x.className === "string" ? x.className : "";
    if (x !== n && (NOTE_TAGS.has(tag) || NOTE_CLASS.test(cls) || x.getAttribute?.("aria-hidden") === "true" || x.getAttribute?.("hidden") != null)) return "";
    const inner = Array.from(x.childNodes, walk).join("");
    return x === n || inline(x) ? inner : ` ${inner} `;
  };
  return walk(n)
    .replace(/\s+/g, " ")
    .replace(/ ([?!.,:;)\]»“”])/g, "$1") // a boundary space never sits before closing punctuation
    .replace(/([(\[«„]) /g, "$1")
    .trim();
}

function textOf(el: Element): string {
  return ownText(el as unknown as TextNodeLike, (x) => getComputedStyle(x as unknown as Element).display === "inline");
}

function sectionLabel(s: Element): { label: string; by: Element | null } {
  const ref = s.getAttribute("aria-labelledby");
  const by = ref ? document.getElementById(ref.split(/\s+/)[0]) : null;
  if (by && textOf(by)) return { label: textOf(by), by };
  const al = s.getAttribute("aria-label")?.trim();
  if (al) return { label: al, by: null };
  const h = s.querySelector("h1,h2,h3");
  return h && textOf(h) ? { label: textOf(h), by: h } : { label: "", by: null };
}

/** An element the page can actually scroll to: on screen in the layout, not inside a fixed or hidden layer. */
function reachable(el: Element, root: Element): boolean {
  if (el.closest(SKIP) || !el.getClientRects().length) return false;
  for (let p: Element | null = el; p && p !== root.parentElement; p = p.parentElement) {
    if (getComputedStyle(p).position === "fixed") return false;
  }
  return true;
}

/** Reads the page's parts from the DOM; gives each kept element an id when it has none (stable, from its label). */
export function collect(root: Element): { el: HTMLElement; label: string; level: number }[] {
  const els = Array.from(root.querySelectorAll<HTMLElement>("section,h1,h2,h3,h4")).filter((e) => reachable(e, root));
  const keyOf = new Map(els.map((e, i) => [e, i]));
  const nodes: RawNode[] = els.map((e, key) => {
    let parent: number | null = null;
    for (let p = e.parentElement?.closest("section") ?? null; p; p = p.parentElement?.closest("section") ?? null) {
      if (keyOf.has(p)) { parent = keyOf.get(p)!; break; }
    }
    if (e.tagName === "SECTION") return { key, kind: "section", label: sectionLabel(e).label, parent, labels: null };
    const sec = e.closest("section");
    const labels = sec && keyOf.has(sec) && sectionLabel(sec).by === e ? keyOf.get(sec)! : null;
    return { key, kind: "heading", label: textOf(e), parent, labels };
  });
  const taken = new Set(Array.from(document.querySelectorAll("[id]"), (x) => x.id));
  return buildList(nodes).map((i) => {
    const el = els[i.key];
    if (!el.id) el.id = slugId(i.label, taken);
    return { el, label: i.label, level: i.level };
  });
}

/** Puts the small three-line button first in the main navigation row (left of "Pametna poljoprivreda") and the drawer at the end of <body>. */
export function mountFunkcije(header: HTMLElement, o: FunkcijeOptions): void {
  const main = document.querySelector<HTMLElement>("main");
  const btn = document.createElement("button");
  btn.className = "fm-btn";
  btn.type = "button";
  btn.setAttribute("aria-haspopup", "dialog");
  btn.setAttribute("aria-expanded", "false");
  btn.setAttribute("aria-controls", "fm");
  btn.setAttribute("aria-label", "Funkcije ove stranice");
  btn.title = "Funkcije";
  btn.innerHTML = LINES;
  header.querySelector(".row")!.prepend(btn);
  const band = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--band-h")) || 90;

  const scrim = document.createElement("div");
  scrim.className = "fm-scrim";
  const fm = document.createElement("aside");
  fm.className = "fm";
  fm.id = "fm";
  fm.setAttribute("role", "dialog");
  fm.setAttribute("aria-modal", "true");
  fm.setAttribute("aria-labelledby", "fm-h");
  fm.setAttribute("data-lenis-prevent", "");
  fm.tabIndex = -1;
  fm.inert = true;
  fm.style.setProperty("--fm-acc", o.accent);
  const link = (l: FmLink) =>
    `<li><a href="${esc(l.href)}"${l.current ? ' aria-current="page"' : ""}><span class="fm-t">${esc(l.label)}</span>${
      l.count ? `<b class="cnt" aria-hidden="true">${l.count > 99 ? "99+" : l.count}</b><span class="sr">, ${l.count} novih</span>` : ""
    }</a></li>`;
  fm.innerHTML = `<div class="fm-top"><h2 id="fm-h">Funkcije</h2><button class="fm-x" type="button" aria-label="Zatvori meni">${CROSS}</button></div>
    <p class="fm-pg"></p>
    <div class="fm-mid"><a class="fm-res" hidden></a><nav aria-label="Djelovi ove stranice"><ol class="fm-list"></ol></nav><p class="fm-none" hidden>Ova stranica je jedna cjelina bez posebnih djelova, pomjerajte je odozgo nadolje.</p>
    <div class="fm-q"><section class="fm-g" aria-labelledby="fm-g1"><h3 id="fm-g1">Brzo</h3><ul class="fm-rows">${o.quick.map(link).join("")}</ul></section>
    <section class="fm-g" aria-labelledby="fm-g2"><h3 id="fm-g2">Ostali alati</h3><ul class="fm-rows">${o.tools.map(link).join("")}</ul></section></div></div>`;
  document.body.append(scrim, fm);
  const list = fm.querySelector<HTMLOListElement>(".fm-list")!;
  const res = fm.querySelector<HTMLAnchorElement>(".fm-res")!;
  const none = fm.querySelector<HTMLElement>(".fm-none")!;

  let parts: { el: HTMLElement; label: string; level: number }[] = [];
  let links: HTMLAnchorElement[] = [];
  let cur = -1;
  let spyRaf = 0;

  const spy = () => {
    spyRaf = 0;
    const i = currentIndex(parts.map((p) => p.el.getBoundingClientRect().top), innerHeight);
    if (i === cur) return;
    links[cur]?.removeAttribute("aria-current");
    cur = i;
    links[cur]?.setAttribute("aria-current", "location");
  };
  const onScroll = () => { if (!spyRaf) spyRaf = requestAnimationFrame(spy); };

  const pageName = () => (typeof o.page === "function" ? o.page() : o.page);
  const render = () => {
    fm.querySelector(".fm-pg")!.textContent = pageName();
    parts = collect(main ?? document.body);
    const marks = treeMarks(parts.map((p) => p.level));
    // each child row draws its own elbow (down from the parent, then a short arrow right) plus the through-lines of open ancestors
    const tree = (i: number, l: number) =>
      l === 0 ? "" : `<span class="fm-tr" aria-hidden="true">${marks[i].pass.map((d) => `<i class="v" style="--d:${d}"></i>`).join("")}<i class="e${marks[i].last ? " z" : ""}" style="--d:${l}"></i></span>`;
    list.innerHTML = parts
      .map((p, i) => `<li><a href="#${p.el.id}" class="l${p.level}" style="--i:${Math.min(i, 10)}">${tree(i, p.level)}<span class="fm-t">${esc(p.label)}</span></a></li>`)
      .join("");
    links = Array.from(list.querySelectorAll("a"));
    none.hidden = parts.length > 0;
    cur = -1;
    spy();
    const last = readLast(o.storage);
    const here = samePath(last?.path ?? "", location.pathname);
    const show = last && !(here && parts[cur]?.el.id === last.id) && (!here || parts.some((p) => p.el.id === last.id));
    res.hidden = !show;
    if (show) {
      res.href = `${last.path}#${last.id}`;
      res.innerHTML = `<span class="fm-t">Nastavi gdje ste stali<span>${esc(last.label)}${here ? "" : `, ${esc(last.page)}`}</span></span>`;
    }
  };

  let lastFocus: HTMLElement | null = null;
  const isOpen = () => fm.classList.contains("on");
  const open = (on: boolean, kb = false) => {
    if (on === isOpen()) return;
    fm.classList.toggle("kb", kb);
    scrim.classList.toggle("kb", kb);
    if (on) {
      render();
      lastFocus = document.activeElement as HTMLElement | null;
      addEventListener("scroll", onScroll, { passive: true });
    } else {
      removeEventListener("scroll", onScroll);
      cancelAnimationFrame(spyRaf);
      spyRaf = 0;
    }
    fm.inert = !on;
    fm.classList.toggle("on", on);
    scrim.classList.toggle("on", on);
    btn.setAttribute("aria-expanded", String(on));
    if (on) {
      // the current part in view inside the list, then focus on it (or the first link)
      const a = links[cur], mid = fm.querySelector<HTMLElement>(".fm-mid")!;
      mid.scrollTop = 0;
      if (a) {
        const r = a.getBoundingClientRect(), m = mid.getBoundingClientRect();
        if (r.bottom > m.bottom) mid.scrollTop = r.top - m.top - m.height / 3;
      }
      // keyboard: focus lands on the part on screen; pointer: on the panel itself, so no focus ring covers the colour box
      if (kb) (a ?? fm.querySelector<HTMLElement>("a:not([hidden]),button"))?.focus({ preventScroll: true });
      else fm.focus({ preventScroll: true });
    } else (lastFocus && document.contains(lastFocus) ? lastFocus : btn).focus({ preventScroll: true });
  };

  btn.addEventListener("click", (e) => open(true, e.detail === 0));
  scrim.addEventListener("pointerdown", () => open(false));
  fm.querySelector(".fm-x")!.addEventListener("click", (e) => open(false, (e as MouseEvent).detail === 0));

  // brings a part into view below the fixed band: a block that already starts with the band's height of padding (the agri steps) goes
  // to the very top, anything else lands just under the band; a part inside its own scrolling panel is scrolled there too
  const reveal = (el: HTMLElement) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const oy = getComputedStyle(p).overflowY;
      if ((oy === "auto" || oy === "scroll") && p.scrollHeight > p.clientHeight) {
        p.scrollTo({ top: p.scrollTop + el.getBoundingClientRect().top - p.getBoundingClientRect().top - 8, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
        el = p;
        break;
      }
    }
    const off = parseFloat(getComputedStyle(el).paddingTop) >= band * 0.8 ? 0 : band + 16;
    o.scrollToY(Math.max(0, el.getBoundingClientRect().top + scrollY - off));
  };
  const go = (el: HTMLElement, label: string, kb: boolean) => {
    writeLast(o.storage, { path: location.pathname, id: el.id, label, page: pageName() });
    open(false, kb);
    reveal(el);
    if (el.hasAttribute("tabindex")) el.focus({ preventScroll: true });
  };
  fm.addEventListener("click", (e) => {
    const a = (e.target as Element).closest<HTMLAnchorElement>("a[href]");
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const kb = e.detail === 0;
    const i = links.indexOf(a);
    if (i >= 0) { e.preventDefault(); go(parts[i].el, parts[i].label, kb); return; }
    const url = new URL(a.href, location.href);
    if (!url.hash || !samePath(url.pathname, location.pathname) || url.search !== location.search) return; // another page: let it load
    const el = document.getElementById(decodeURIComponent(url.hash.slice(1)));
    if (!el || !reachable(el, document.body)) return;
    e.preventDefault();
    if (a === res) go(el, textOf(res.querySelector(".fm-t span") ?? res), kb);
    else { open(false, kb); reveal(el); }
  });

  addEventListener("keydown", (e) => {
    if (!isOpen()) return;
    if (e.key === "Escape") { e.preventDefault(); open(false, true); return; }
    if (e.key !== "Tab") return;
    const f = Array.from(fm.querySelectorAll<HTMLElement>("a[href],button")).filter((x) => !x.closest("[hidden]") && x.getClientRects().length);
    const i = f.indexOf(document.activeElement as HTMLElement);
    if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && (i === f.length - 1 || i < 0)) { e.preventDefault(); f[0].focus(); }
  });

  // swipe left to close (touch and pen): the panel follows the finger 1:1, resists past its open edge, and a flick or a pull past a third
  // of its width closes it; otherwise it settles back from where the finger left it (the CSS transition starts from the inline value)
  let drag: { id: number; x: number; y: number; dx: number; on: boolean; t: number; vx: number } | null = null;
  let swallowClick = false;
  const rubber = (d: number, w: number) => (d * w * 0.55) / (w + 0.55 * Math.abs(d));
  fm.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" || drag || !isOpen()) return; // one finger at a time
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, on: false, t: e.timeStamp, vx: 0 };
  });
  fm.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.on) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { drag = null; return; } // the list is being scrolled
      if (Math.abs(dx) < 10) return;
      drag.on = true;
      fm.setPointerCapture(e.pointerId);
      fm.classList.add("drag");
      scrim.classList.add("drag");
    }
    const dt = Math.max(1, e.timeStamp - drag.t);
    drag.vx = (dx - drag.dx) / dt;
    drag.dx = dx;
    drag.t = e.timeStamp;
    const x = dx < 0 ? dx : rubber(dx, fm.offsetWidth);
    fm.style.transform = `translate3d(${x.toFixed(1)}px,0,0)`;
    scrim.style.opacity = String(Math.max(0, 1 + Math.min(0, dx) / fm.offsetWidth));
  });
  const end = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    if (!d.on) return;
    swallowClick = true;
    setTimeout(() => (swallowClick = false), 0);
    fm.classList.remove("drag");
    scrim.classList.remove("drag");
    fm.style.transform = "";
    scrim.style.opacity = "";
    if (d.dx < 0 && (d.dx < -fm.offsetWidth / 3 || d.vx < -0.11)) open(false);
  };
  fm.addEventListener("pointerup", end);
  fm.addEventListener("pointercancel", end);
  fm.addEventListener("click", (e) => { if (swallowClick) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
}
