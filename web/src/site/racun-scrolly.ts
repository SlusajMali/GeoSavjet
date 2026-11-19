// "Način računanja", live example (2026-11-19, owner's request: a page you watch while scrolling). One sticky panel (formula
// with the example's numbers, a bar per input, the running result) beside a column of short steps; the step in the reading
// zone sets the panel. Numbers come from step builders (racun-examples.ts) that read the app's own data, never typed here.
// No library: IntersectionObserver picks the step, CSS transitions move the bars, WAAPI flies a number from its row into
// the formula. prefers-reduced-motion: every change is instant.

export type Tag = "stvarni podaci" | "procjena" | "demo";

export interface Bar {
  key: string;
  label: string;
  /** what the number is, in its own unit (shown small beside the label) */
  raw?: string;
  /** bar length 0..1 */
  value: number;
  /** the number shown at the end of the row */
  num: string;
  tag?: Tag;
  /** dim = not part of this step; hot = the input this step is about */
  state?: "dim" | "hot";
}

export interface Panel {
  /** formula with the example's numbers; an element with data-from="<bar key>" receives the number flying from that row */
  eq: string;
  bars: Bar[];
  /** a thin vertical line across the bars, e.g. the threshold 60 of 100 */
  mark?: { at: number; label: string };
  total: { label: string; value: number; digits: number; unit?: string; tag: Tag };
}

export interface Step {
  title: string;
  html: string;
  panel: Panel;
}

export interface Example {
  id: string;
  label: string;
}

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/** fixed decimals, decimal comma, dot thousands (toLocaleString("bs") falls back to English in some browsers) */
export function fmt(v: number, d: number): string {
  const [i, f] = Math.abs(v).toFixed(d).split(".");
  return (v < 0 && Number(Math.abs(v).toFixed(d)) !== 0 ? "−" : "") + i.replace(/\B(?=(\d{3})+(?!\d))/g, ".") + (f ? "," + f : "");
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function mountScrolly(host: HTMLElement, opts: { title: string; intro: string; examples: Example[]; build: (id: string) => Promise<Step[]> }): void {
  host.classList.add("sc");
  const head = el("div", "sc-head");
  const h2 = el("h2", undefined, opts.title);
  h2.id = `${host.id || "sc"}-t`;
  const intro = el("p", "intro", opts.intro);
  const chips = el("div", "sc-chips");
  chips.setAttribute("role", "group");
  chips.setAttribute("aria-label", "Primjer za račun");
  head.append(h2, intro, chips);

  const body = el("div", "sc-body");
  const steps = el("ol", "sc-steps");
  const panel = el("div", "sc-pan");
  panel.setAttribute("aria-live", "polite");
  const eq = el("div", "sc-eq m");
  const rows = el("div", "sc-rows");
  const total = el("div", "sc-total");
  const totalLabel = el("p", "sc-tl");
  const totalNum = el("p", "sc-tn");
  const totalTag = el("span", "sc-tag");
  total.append(totalLabel, totalNum, totalTag);
  panel.append(eq, rows, total);
  body.append(panel, steps);
  host.replaceChildren(head, body);

  let data: Step[] = [];
  let active = -1;
  let shown = 0; // the total currently on screen, for the count from old to new
  let tween = 0;
  const rowEls = new Map<string, HTMLElement>();

  function setTotal(t: Panel["total"]) {
    totalLabel.textContent = t.label;
    totalTag.textContent = t.tag;
    totalTag.dataset.tag = t.tag;
    const unit = t.unit ? ` ${t.unit}` : "";
    cancelAnimationFrame(tween);
    const from = shown;
    const to = t.value;
    shown = to;
    if (reduced() || from === to) {
      totalNum.textContent = fmt(to, t.digits) + unit;
      return;
    }
    const t0 = performance.now();
    const tick = (now: number) => {
      const k = Math.min(1, (now - t0) / 700);
      const e = 1 - Math.pow(1 - k, 3);
      totalNum.textContent = fmt(from + (to - from) * e, t.digits) + unit;
      if (k < 1) tween = requestAnimationFrame(tick);
    };
    tween = requestAnimationFrame(tick);
  }

  function render(p: Panel) {
    const before = new Map<string, DOMRect>();
    for (const [k, r] of rowEls) before.set(k, r.querySelector(".sc-n")!.getBoundingClientRect());
    eq.innerHTML = p.eq;
    const keep = new Set(p.bars.map((b) => b.key));
    for (const [k, r] of rowEls) if (!keep.has(k)) (r.remove(), rowEls.delete(k));
    p.bars.forEach((b, i) => {
      let r = rowEls.get(b.key);
      if (!r) {
        r = el("div", "sc-row");
        const l = el("span", "sc-l");
        l.append(el("span"), el("span", "sc-raw"));
        const track = el("span", "sc-track");
        track.append(el("span", "sc-bar"));
        r.append(l, track, el("span", "sc-n"), el("span", "sc-tag"));
        rowEls.set(b.key, r);
      }
      if (rows.children[i] !== r) rows.insertBefore(r, rows.children[i] ?? null);
      r.dataset.state = b.state ?? "";
      r.children[0].children[0].textContent = b.label;
      r.children[0].children[1].textContent = b.raw ?? "";
      (r.children[1].firstChild as HTMLElement).style.transform = `scaleX(${Math.max(0, Math.min(1, b.value))})`;
      r.children[2].textContent = b.num;
      r.children[3].textContent = b.tag ?? "";
      (r.children[3] as HTMLElement).dataset.tag = b.tag ?? "";
    });
    rows.style.setProperty("--mark", p.mark ? String(p.mark.at) : "");
    rows.dataset.mark = p.mark ? p.mark.label : "";
    rows.classList.toggle("has-mark", !!p.mark);
    setTotal(p.total);
    if (reduced()) return;
    // the numbers this step is about travel from their row into the formula (transform and opacity only)
    const pr = panel.getBoundingClientRect();
    for (const target of eq.querySelectorAll<HTMLElement>("[data-from]")) {
      const src = before.get(target.dataset.from!) ?? rowEls.get(target.dataset.from!)?.querySelector(".sc-n")!.getBoundingClientRect();
      if (!src) continue;
      const dst = target.getBoundingClientRect();
      const fly = el("span", "sc-fly m", target.textContent ?? "");
      fly.style.left = `${dst.left - pr.left}px`;
      fly.style.top = `${dst.top - pr.top}px`;
      panel.append(fly);
      target.style.opacity = "0";
      const a = fly.animate(
        [{ transform: `translate(${src.left - dst.left}px,${src.top - dst.top}px)`, opacity: 0.4 }, { transform: "none", opacity: 1 }],
        { duration: 650, easing: "cubic-bezier(.77,0,.175,1)" },
      );
      a.onfinish = a.oncancel = () => {
        fly.remove();
        target.style.opacity = "";
      };
    }
  }

  function activate(i: number) {
    if (i === active || !data[i]) return;
    active = i;
    steps.querySelectorAll("li").forEach((li, j) => li.classList.toggle("on", j === i));
    render(data[i].panel);
  }

  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) if (e.isIntersecting) activate(Number((e.target as HTMLElement).dataset.i));
    },
    // phone: the panel sits on top, so the reading zone is the lower part of the screen
    // root: document keeps rootMargin working inside an iframe too (the implicit root would be the top window)
    { root: document, rootMargin: matchMedia("(max-width:960px)").matches ? "-72% 0px -14% 0px" : "-50% 0px -40% 0px" },
  );

  let seq = 0;
  async function pick(id: string, btn: HTMLButtonElement) {
    for (const b of chips.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b === btn));
    host.setAttribute("aria-busy", "true");
    // a slower earlier pick must not overwrite the newer one
    const my = ++seq;
    try {
      const next = await opts.build(id);
      if (my !== seq) return;
      data = next;
    } catch {
      if (my !== seq) return;
      host.removeAttribute("aria-busy");
      steps.replaceChildren(el("li", "sc-err", "Podaci za ovaj primjer se nijesu učitali. Osvježite stranicu ili izaberite drugi primjer."));
      return;
    }
    host.removeAttribute("aria-busy");
    io.disconnect();
    steps.replaceChildren(
      ...data.map((s, i) => {
        const li = el("li");
        li.dataset.i = String(i);
        const h = el("h3", undefined, s.title);
        const d = el("div");
        d.innerHTML = s.html;
        li.append(h, d);
        io.observe(li);
        return li;
      }),
    );
    const keep = active < 0 ? 0 : Math.min(active, data.length - 1);
    active = -1;
    activate(keep);
  }

  opts.examples.forEach((ex, i) => {
    const b = el("button", undefined, ex.label);
    b.type = "button";
    b.addEventListener("click", () => void pick(ex.id, b));
    chips.append(b);
    if (i === 0) void pick(ex.id, b);
  });
}
