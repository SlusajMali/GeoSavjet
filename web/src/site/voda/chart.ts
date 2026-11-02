// The month-by-month chart of one lake: the satellite value as a line that breaks wherever a month has no value
// (gaps are never filled), the usual range for that time of the year as a band, the chosen month as a marker.
import { MIN_BASELINE, type LakeSeries } from "../../analysis/water";
import { fmt, monthLabel, readingAt, reasonText, type Metric, type Reading } from "./model";

export interface ChartOptions {
  series: LakeSeries;
  metric: Metric;
  /** the months drawn, in order */
  months: string[];
  selected: string;
  onPick(month: string): void;
  onHover(r: Reading | null): void;
  /** chart height in px (default 190) */
  height?: number;
}

const NS = "http://www.w3.org/2000/svg";
const el = (tag: string, attrs: Record<string, string | number> = {}, text?: string) => {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, String(attrs[k]));
  if (text !== undefined) e.textContent = text;
  return e;
};

const short = (metric: Metric, v: number) => (metric === "ext" ? (v < 10 ? v.toFixed(2) : v.toFixed(1)) : v.toFixed(3)).replace(".", ",");

export function renderChart(host: HTMLElement, o: ChartOptions) {
  const W = Math.max(280, host.clientWidth), H = o.height ?? 190;
  const m = { l: W < 520 ? 44 : 54, r: 12, t: 14, b: 34 };
  const iw = W - m.l - m.r, ih = H - m.t - m.b;
  const reads = o.months.map((mo) => readingAt(o.series, mo, o.metric));
  const n = o.months.length;
  const x = (i: number) => m.l + (n <= 1 ? iw / 2 : (i / (n - 1)) * iw);

  const vals: number[] = [];
  for (const r of reads) {
    if (r.value !== null) vals.push(r.value);
    if (r.baselineN >= MIN_BASELINE && r.p10 !== null && r.p90 !== null) vals.push(r.p10, r.p90);
  }
  let lo = vals.length ? Math.min(...vals) : 0, hi = vals.length ? Math.max(...vals) : 1;
  if (hi - lo < 1e-9) { hi = lo + 1; lo -= 0.0 }
  const pad = (hi - lo) * 0.1;
  lo -= pad; hi += pad;
  const y = (v: number) => m.t + ih - ((v - lo) / (hi - lo)) * ih;

  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: "chart-svg", role: "img", "aria-label": `Grafikon: ${o.series.label}, mjesečne satelitske vrijednosti` });

  // y grid and labels (none when the whole period has no value)
  for (let k = 0; k <= 2 && vals.length > 0; k++) {
    const v = lo + ((hi - lo) * k) / 2, yy = y(v);
    svg.append(el("line", { x1: m.l, x2: W - m.r, y1: yy, y2: yy, class: "grid" }));
    svg.append(el("text", { x: m.l - 8, y: yy + 4, class: "tick", "text-anchor": "end" }, vals.length ? short(o.metric, v) : ""));
  }
  // x ticks: every January
  o.months.forEach((mo, i) => {
    if (mo.endsWith("-01") || (i === 0 && n < 14)) {
      svg.append(el("line", { x1: x(i), x2: x(i), y1: m.t + ih, y2: m.t + ih + 5, class: "axis" }));
      if (!(i > 0 && x(i) - m.l < 4)) svg.append(el("text", { x: x(i), y: H - 12, class: "tick", "text-anchor": i === 0 ? "start" : "middle" }, mo.slice(0, 4) + "."));
    }
  });
  svg.append(el("line", { x1: m.l, x2: W - m.r, y1: m.t + ih, y2: m.t + ih, class: "axis" }));

  // usual range band, drawn in runs that have a baseline
  let run: number[] = [];
  const flush = () => {
    if (run.length > 0) {
      const top = run.map((i) => `${x(i).toFixed(1)},${y(reads[i].p90 as number).toFixed(1)}`);
      const bot = [...run].reverse().map((i) => `${x(i).toFixed(1)},${y(reads[i].p10 as number).toFixed(1)}`);
      if (run.length === 1) {
        const i = run[0];
        svg.append(el("rect", { x: x(i) - 3, y: y(reads[i].p90 as number), width: 6, height: Math.max(1, y(reads[i].p10 as number) - y(reads[i].p90 as number)), class: "band" }));
      } else svg.append(el("polygon", { points: [...top, ...bot].join(" "), class: "band" }));
    }
    run = [];
  };
  reads.forEach((r, i) => (r.baselineN >= MIN_BASELINE && r.p10 !== null && r.p90 !== null ? run.push(i) : flush()));
  flush();

  // value line, broken at gaps
  let seg: string[] = [];
  const flushLine = () => {
    if (seg.length > 1) svg.append(el("polyline", { points: seg.join(" "), class: "line" }));
    seg = [];
  };
  reads.forEach((r, i) => {
    if (r.value === null) { flushLine(); return; }
    seg.push(`${x(i).toFixed(1)},${y(r.value).toFixed(1)}`);
  });
  flushLine();
  const rad = n > 50 ? 1.8 : 2.6;
  reads.forEach((r, i) => {
    if (r.value !== null) svg.append(el("circle", { cx: x(i), cy: y(r.value), r: rad, class: "dot" }));
    else svg.append(el("line", { x1: x(i), x2: x(i), y1: m.t + ih - 7, y2: m.t + ih, class: "gap" }));
  });

  if (vals.length === 0) {
    svg.append(el("text", { x: m.l + iw / 2, y: m.t + ih / 2, class: "empty", "text-anchor": "middle" }, "U ovom razdoblju nema nijedne upotrebljive vrijednosti."));
  }

  // chosen month
  const si = o.months.indexOf(o.selected);
  if (si >= 0) {
    svg.append(el("line", { x1: x(si), x2: x(si), y1: m.t, y2: m.t + ih, class: "pick" }));
    const r = reads[si];
    if (r.value !== null) svg.append(el("circle", { cx: x(si), cy: y(r.value), r: 5, class: "pick-dot" }));
  }
  const hov = el("line", { x1: 0, x2: 0, y1: m.t, y2: m.t + ih, class: "hover", visibility: "hidden" });
  svg.append(hov);

  // hit area: one pointer layer over the whole plot
  const hit = el("rect", { x: m.l, y: m.t, width: iw, height: ih + 6, fill: "transparent", class: "hit" });
  svg.append(hit);
  const idxAt = (clientX: number) => {
    const r = svg.getBoundingClientRect();
    const px = ((clientX - r.left) / r.width) * W;
    return Math.max(0, Math.min(n - 1, Math.round(((px - m.l) / iw) * (n - 1))));
  };
  hit.addEventListener("pointermove", (e) => {
    const i = idxAt((e as PointerEvent).clientX);
    hov.setAttribute("x1", String(x(i)));
    hov.setAttribute("x2", String(x(i)));
    hov.setAttribute("visibility", "visible");
    o.onHover(reads[i]);
  });
  hit.addEventListener("pointerleave", () => { hov.setAttribute("visibility", "hidden"); o.onHover(null); });
  hit.addEventListener("click", (e) => o.onPick(o.months[idxAt((e as MouseEvent).clientX)]));

  svg.setAttribute("tabindex", "0");
  svg.addEventListener("keydown", (e) => {
    const k = (e as KeyboardEvent).key;
    const i = Math.max(0, o.months.indexOf(o.selected));
    const j = k === "ArrowLeft" ? i - 1 : k === "ArrowRight" ? i + 1 : k === "Home" ? 0 : k === "End" ? n - 1 : -1;
    if (j >= 0 && j < n) { e.preventDefault(); o.onPick(o.months[j]); }
  });

  const hadFocus = host.contains(document.activeElement);
  host.replaceChildren(svg);
  if (hadFocus) svg.focus({ preventScroll: true });
}

/** The words under the chart for a hovered or chosen month. */
export function chartCaption(metric: Metric, r: Reading): string {
  if (r.value === null) return `${monthLabel(r.month)}: nema vrijednosti, ${reasonText(r.reason)}.`;
  return `${monthLabel(r.month)}: ${fmt(metric, r.value)}`;
}
