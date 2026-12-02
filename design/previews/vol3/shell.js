// vol3 mockups: header with the new order and the Demo drop-down (disclosure pattern: a button and a list of links).
const LINKS = [
  ["poljoprivreda", "Pametna poljoprivreda"],
  ["parcela", "Moja parcela"],
  ["obavjestenja", "Obavještenja", "mail.html"],
  ["solarni", "Solarni potencijal", "solar.html"],
  ["ekoloska", "Ekološka svijest"],
];
const DEMO = [["poslovna", "Poslovna lokacija"], ["voda", "Monitoring kvaliteta vode"]];

const DEMO_TAG = `<span class="demo" aria-label="demo">demo</span>`;

/** Links without a mockup file only move the active mark; `stay` keeps every link on the page (nav.html). */
export function initHeader(active, { stay = false } = {}) {
  const header = document.createElement("header");
  header.className = "top";
  const link = ([id, label, href], cls = "") => `<a href="${!stay && href ? href : "#"}" data-id="${id}" class="${cls}">${label}</a>`;
  header.innerHTML = `<div class="bg"></div>
    <div class="r1"><a class="mark" href="nav.html">GeoSavjet</a><nav class="lk" aria-label="Brzi linkovi"><a href="#">Kako radi</a><a href="#">Funkcionalnosti</a></nav></div>
    <nav class="row" aria-label="Glavna navigacija"><div class="opts"><i class="pill" aria-hidden="true"></i>${LINKS.map((l) => (l[0] === "obavjestenja" ? link(l, "ob").replace("</a>", `<b class="cnt" aria-label="2 nova">2</b></a>`) : link(l, l[0] === "parcela" ? "mp-tab" : ""))).join("")}</div>
      <button type="button" class="dm-btn" id="dm-btn" aria-expanded="false" aria-controls="dm">Demo<svg viewBox="0 0 11 7" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M1 1l4.5 4.5L10 1"/></svg></button>
      <ul class="dm" id="dm" aria-label="Demo djelovi">${DEMO.map((l) => `<li>${link(l).replace("</a>", DEMO_TAG + "</a>")}</li>`).join("")}<li class="dm-n">Prikaz s trenutnim podacima, nije osnova za stvarnu odluku.</li></ul></nav>`;
  document.body.prepend(header);
  const $ = (s) => header.querySelector(s);
  const btn = $("#dm-btn"), menu = $("#dm"), opts = $(".opts"), pill = $(".pill");
  const items = [...menu.querySelectorAll("a")];

  const isOpen = () => btn.getAttribute("aria-expanded") === "true";
  const open = (on, kb = false) => {
    menu.classList.toggle("kb", kb); // keyboard opens and closes at once, without motion
    btn.setAttribute("aria-expanded", String(on));
    if (on) menu.style.left = `${btn.offsetLeft}px`;
    menu.classList.toggle("open", on);
  };
  btn.addEventListener("click", (e) => open(!isOpen(), e.detail === 0));
  btn.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowDown") return;
    e.preventDefault();
    open(true, true);
    items[0].focus();
  });
  menu.addEventListener("keydown", (e) => {
    const i = items.indexOf(document.activeElement);
    const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: items.length - 1 }[e.key];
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
  addEventListener("pointerdown", (e) => { if (isOpen() && !e.target.closest(".dm,.dm-btn")) open(false); });
  $(".row").addEventListener("focusout", (e) => { if (isOpen() && e.relatedTarget && !e.relatedTarget.closest(".dm,.dm-btn")) open(false, true); });

  // the pill on the same spring as web/src/site/shell.ts; Moja parcela never carries it, Demo has its own
  const links = [...opts.querySelectorAll("a:not(.mp-tab)")];
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let x = 0, w = 0, vx = 0, vw = 0, tx = 0, tw = 0, raf = 0, last = 0, cur = active;
  const draw = () => { const q = Math.min(Math.abs(vx) / 2600, 0.3); pill.style.transform = `translate3d(${x.toFixed(2)}px,0,0) scale(${((w / 100) * (1 + q)).toFixed(4)},${(1 - q * 0.45).toFixed(4)})`; };
  const step = (t) => {
    const d = Math.min(0.032, (t - last) / 1000 || 0.016);
    last = t;
    vx += ((tx - x) * 330 - vx * 15) * d; x += vx * d;
    vw += ((tw - w) * 330 - vw * 15) * d; w += vw * d;
    if (Math.abs(tx - x) < 0.2 && Math.abs(vx) < 4 && Math.abs(tw - w) < 0.2) { x = tx; w = tw; vx = vw = 0; raf = 0; draw(); return; }
    draw();
    raf = requestAnimationFrame(step);
  };
  const mark = (id, jump) => {
    cur = id;
    const l = links.find((e) => e.dataset.id === id);
    header.querySelectorAll("[data-id]").forEach((e) => {
      const on = e.dataset.id === id;
      e.classList.toggle("on", on);
      if (on) e.setAttribute("aria-current", "page"); else e.removeAttribute("aria-current");
    });
    btn.classList.toggle("on", DEMO.some((d) => d[0] === id));
    pill.style.opacity = l ? 1 : 0;
    const show = l ?? (id === "parcela" ? opts.querySelector(".mp-tab") : null);
    if (show && opts.scrollWidth > opts.clientWidth) opts.scrollLeft = Math.max(0, show.offsetLeft - 24);
    if (!l) return;
    const first = w === 0;
    tx = l.offsetLeft; tw = l.offsetWidth;
    if (jump || first || calm.matches) { cancelAnimationFrame(raf); raf = 0; x = tx; w = tw; vx = vw = 0; draw(); }
    else { last = performance.now(); raf ||= requestAnimationFrame(step); }
  };
  mark(active, true);
  document.fonts?.ready.then(() => mark(cur, true));
  addEventListener("resize", () => { mark(cur, true); if (isOpen()) open(true, true); });
  header.addEventListener("click", (e) => {
    const l = e.target.closest("a");
    if (!l || l.getAttribute("href") !== "#") return;
    e.preventDefault();
    if (!l.dataset.id || !stay) return;
    const fromMenu = !!l.closest(".dm");
    mark(l.dataset.id);
    open(false, e.detail === 0);
    if (fromMenu) btn.focus({ preventScroll: true });
  });
  return { open, mark };
}
