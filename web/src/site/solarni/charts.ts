// Small SVG charts for the Solarni page: sun path (hero), monthly yield, PVGIS check. Text stays in ink tokens, marks in the blue ramp.
import type { PvgisPlace, Validation } from "./data";

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
const dec = (n: number, d = 1) => n.toFixed(d).replace(".", ",");

export interface SunCurve {
  key: string;
  label: string;
  decl: number;
  noonAlt: number;
  d: string;
}

const W = 800, H = 440, X0 = 56, X1 = 764, YB = 392, K = 4.7, AZ0 = 40, AZ1 = 320;
const px = (az: number) => X0 + ((az - AZ0) / (AZ1 - AZ0)) * (X1 - X0);
const py = (alt: number) => YB - alt * K;

/** Sun altitude and azimuth (from north, clockwise) for latitude, declination and hour angle, all in degrees. */
export function sunPosition(lat: number, decl: number, hourAngle: number): { alt: number; az: number } {
  const p = rad(lat), d = rad(decl), h = rad(hourAngle);
  const sinAlt = Math.sin(p) * Math.sin(d) + Math.cos(p) * Math.cos(d) * Math.cos(h);
  const alt = Math.asin(sinAlt);
  const cosAz = (Math.sin(d) - sinAlt * Math.sin(p)) / (Math.cos(alt) * Math.cos(p));
  let az = deg(Math.acos(Math.max(-1, Math.min(1, cosAz))));
  if (hourAngle > 0) az = 360 - az;
  return { alt: deg(alt), az };
}

export function sunCurves(lat: number): SunCurve[] {
  const defs = [
    { key: "jun", label: "21. jun", decl: 23.44 },
    { key: "mar", label: "21. mart i 23. septembar", decl: 0 },
    { key: "dec", label: "21. decembar", decl: -23.44 },
  ];
  return defs.map((c) => {
    const cosH0 = -Math.tan(rad(lat)) * Math.tan(rad(c.decl));
    const h0 = deg(Math.acos(Math.max(-1, Math.min(1, cosH0))));
    const pts: string[] = [];
    for (let i = 0; i <= 90; i++) {
      const { alt, az } = sunPosition(lat, c.decl, -h0 + (2 * h0 * i) / 90);
      pts.push(`${i === 0 ? "M" : "L"}${px(az).toFixed(1)} ${py(Math.max(0, alt)).toFixed(1)}`);
    }
    return { ...c, noonAlt: 90 - lat + c.decl, d: pts.join("") };
  });
}

/** Hero chart: three real sun paths for the latitude of Montenegro. The june path gets the moving dot (see animateSun). */
export function sunPathSvg(lat: number): string {
  const cs = sunCurves(lat);
  const grid = [0, 20, 40, 60]
    .map((a) => `<line x1="${X0}" x2="${X1}" y1="${py(a)}" y2="${py(a)}" class="ax"/><text x="${X0 - 12}" y="${py(a) + 4}" text-anchor="end" class="tx">${a}°</text>`)
    .join("");
  const dirs = [[90, "istok"], [180, "jug"], [270, "zapad"]]
    .map(([a, n]) => `<text x="${px(a as number)}" y="${YB + 30}" text-anchor="middle" class="tx">${n}</text>`)
    .join("");
  const curves = cs
    .map((c, i) => {
      const lx = px(180) + (i === 1 ? 0 : 0);
      return `<path d="${c.d}" class="curve c${i}" id="sunpath-${c.key}"/>
      <text x="${lx}" y="${py(c.noonAlt) - 12}" text-anchor="middle" class="tx lb">${c.label}, podne ${dec(c.noonAlt)}°</text>`;
    })
    .join("");
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Putanja sunca na nebu iznad Crne Gore za tri dana u godini" focusable="false">
    ${grid}<line x1="${X0}" x2="${X1}" y1="${YB}" y2="${YB}" class="hz"/>${dirs}${curves}
    <g id="sundot"><rect x="-6" y="-6" width="12" height="12"/></g></svg>`;
}

/** Slowly walks a small marker along the june path. Static under reduced motion, paused off screen. */
export function animateSun(svg: SVGSVGElement): void {
  const path = svg.querySelector<SVGPathElement>("#sunpath-jun");
  const dot = svg.querySelector<SVGGElement>("#sundot");
  if (!path || !dot) return;
  const len = path.getTotalLength();
  const place = (t: number) => {
    const p = path.getPointAtLength(len * t);
    dot.setAttribute("transform", `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`);
  };
  place(0.5);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  // the three curves draw themselves once, when the figure scrolls into view (stroke offset only)
  svg.querySelectorAll<SVGPathElement>(".curve").forEach((c, i) => {
    const l = c.getTotalLength();
    const dashed = c.classList.contains("c2");
    c.style.opacity = "0";
    new IntersectionObserver((es, ob) => {
      if (!es[0].isIntersecting) return;
      ob.disconnect();
      c.style.opacity = "";
      c.animate(dashed ? [{ opacity: 0 }, { opacity: 1 }] : [{ strokeDasharray: `${l} ${l}`, strokeDashoffset: l }, { strokeDasharray: `${l} ${l}`, strokeDashoffset: 0 }], { duration: 1600, delay: i * 250, easing: "cubic-bezier(.23,1,.32,1)", fill: "backwards" });
    }, { threshold: 0.4 }).observe(svg);
  });
  let visible = true;
  new IntersectionObserver((es) => { visible = es[0].isIntersecting; }).observe(svg);
  const PERIOD = 42000;
  const t0 = performance.now();
  const frame = (now: number) => {
    if (visible) {
      const u = ((now - t0) % PERIOD) / PERIOD;
      // sunrise to sunset and back, slow at both ends so the marker never jumps
      place(0.5 - 0.47 * Math.cos(2 * Math.PI * u));
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

const MONTHS = ["jan", "feb", "mar", "apr", "maj", "jun", "jul", "avg", "sep", "okt", "nov", "dec"];

/** Monthly energy of 1 kWp at one PVGIS place (kWh per kWp per month). Direct label on the peak only. */
export function monthlySvg(p: PvgisPlace): string {
  const w = 520, h = 210, l = 36, b = 176, top = 18;
  const max = Math.max(...p.E_m);
  const top5 = Math.ceil(max / 50) * 50;
  const bw = (w - l - 4) / 12;
  const grid = [0, 50, 100, 150].filter((v) => v <= top5)
    .map((v) => {
      const y = b - (v / top5) * (b - top);
      return `<line x1="${l}" x2="${w}" y1="${y}" y2="${y}" class="ax"/><text x="${l - 6}" y="${y + 4}" text-anchor="end" class="tx">${v}</text>`;
    })
    .join("");
  const peak = p.E_m.indexOf(max);
  const bars = p.E_m
    .map((v, i) => {
      const hh = (v / top5) * (b - top);
      const x = l + i * bw + 1;
      return `<rect x="${x.toFixed(1)}" y="${(b - hh).toFixed(1)}" width="${(bw - 2).toFixed(1)}" height="${hh.toFixed(1)}" class="bar${i === peak ? " pk" : ""}"><title>${MONTHS[i]}: ${dec(v)} kWh po kWp</title></rect><text x="${(x + (bw - 2) / 2).toFixed(1)}" y="${b + 18}" text-anchor="middle" class="tx">${MONTHS[i]}</text>`;
    })
    .join("");
  const lab = `<text x="${(l + peak * bw + bw / 2).toFixed(1)}" y="${(b - (max / top5) * (b - top) - 6).toFixed(1)}" text-anchor="middle" class="tx lb">${dec(max)}</text>`;
  return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Mjesečna proizvodnja jednog kilovata snage, ${p.name}" focusable="false">${grid}${bars}${lab}</svg>`;
}

/** Difference of our yield from PVGIS at the 10 named places: one bar per place from the zero line. Range fixed at plus and minus 10 percent. */
export function validationSvg(v: Validation): string {
  const rows = v.validation;
  const rh = 26, left = 124, w = 520, right = 52, zero = left + (w - left - right) / 2, half = (w - left - right) / 2;
  const h = rows.length * rh + 34;
  const lim = Math.max(10, Math.ceil(Math.max(...rows.map((r) => Math.abs(r.err_kwh_pct))) / 5) * 5);
  const sx = (e: number) => (Math.max(-lim, Math.min(lim, e)) / lim) * half;
  const ticks = [-lim, -lim / 2, 0, lim / 2, lim]
    .map((t) => `<line x1="${zero + sx(t)}" x2="${zero + sx(t)}" y1="6" y2="${rows.length * rh + 6}" class="${t === 0 ? "hz" : "ax"}"/><text x="${zero + sx(t)}" y="${h - 6}" text-anchor="middle" class="tx">${t > 0 ? "+" : ""}${t} %</text>`)
    .join("");
  const bars = rows
    .map((r, i) => {
      const y = 10 + i * rh;
      const e = r.err_kwh_pct;
      const x = e >= 0 ? zero : zero + sx(e);
      return `<text x="${left - 10}" y="${y + 12}" text-anchor="end" class="tx n">${r.name}</text>
      <rect x="${x}" y="${y}" width="${Math.max(2, Math.abs(sx(e)))}" height="14" class="bar"><title>${r.name}: PVGIS ${Math.round(r.pvgis_kwh_kwp)}, naš model ${Math.round(r.model_kwh_kwp)} kWh po kWp</title></rect>
      <text x="${w - right + 8}" y="${y + 12}" class="tx">${e > 0 ? "+" : ""}${dec(e)} %</text>`;
    })
    .join("");
  return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Razlika naše procjene od PVGIS-a na deset mjesta" focusable="false">${ticks}${bars}</svg>`;
}

/** Mini ring: a part of the whole circle, here the average difference from PVGIS (3,7 percent). Track in blue, the part in the sun yellow. */
export function ringSvg(pct: number, centre: string, aria: string): string {
  const r = 44, c = 2 * Math.PI * r, f = Math.max(0.004, Math.min(1, pct / 100));
  return `<svg viewBox="0 0 120 120" class="ring" role="img" aria-label="${aria}" focusable="false">
    <circle cx="60" cy="60" r="${r}" class="ring-t"/>
    <circle cx="60" cy="60" r="${r}" class="ring-v" stroke-dasharray="${(c * f).toFixed(2)} ${c.toFixed(2)}" transform="rotate(-90 60 60)"/>
    <text x="60" y="66" text-anchor="middle" class="ring-n">${centre}</text></svg>`;
}

/** Ten places as ten short vertical bars around the zero line (difference from PVGIS, range plus and minus 10 percent). Names are in the tooltips.
 *  The +10 % and -10 % labels are HTML next to the chart (ui.ts), so they keep a readable size when the chart is scaled down. */
export function validationMiniSvg(v: Validation): string {
  const rows = v.validation, w = 300, h = 96, mid = 48, bw = 18, gap = (w - rows.length * bw) / (rows.length + 1);
  const sy = (e: number) => (Math.max(-10, Math.min(10, e)) / 10) * 40;
  const bars = rows
    .map((r, i) => {
      const x = gap + i * (bw + gap), e = r.err_kwh_pct, hh = Math.max(2, Math.abs(sy(e)));
      return `<rect x="${x.toFixed(1)}" y="${(e >= 0 ? mid - hh : mid).toFixed(1)}" width="${bw}" height="${hh.toFixed(1)}" class="bar"><title>${r.name}: ${e > 0 ? "+" : ""}${dec(e)} %</title></rect>`;
    })
    .join("");
  return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Razlika naše procjene od PVGIS-a na ${rows.length} mjesta" focusable="false">
    <line x1="0" x2="${w}" y1="${mid - 40}" y2="${mid - 40}" class="ax"/><line x1="0" x2="${w}" y1="${mid + 40}" y2="${mid + 40}" class="ax"/><line x1="0" x2="${w}" y1="${mid}" y2="${mid}" class="hz"/>
    ${bars}</svg>`;
}

/** Twelve monthly values (kWh per kWp) as small bars with one-letter month labels, for the click popup. */
export function monthsMiniSvg(values: number[], unit = "kWh po kWp"): string {
  const w = 264, h = 84, l = 2, b = 66, bw = (w - l) / 12, max = Math.max(...values);
  const pk = values.indexOf(max), letters = "JFMAMJJASOND";
  const bars = values
    .map((v, i) => {
      const hh = (v / max) * (b - 14), x = l + i * bw + 1;
      return `<rect x="${x.toFixed(1)}" y="${(b - hh).toFixed(1)}" width="${(bw - 2).toFixed(1)}" height="${hh.toFixed(1)}" class="bar${i === pk ? " pk" : ""}" data-i="${i}"><title>${MONTHS[i]}: ${dec(v)} ${unit}</title></rect><text x="${(x + (bw - 2) / 2).toFixed(1)}" y="${b + 13}" text-anchor="middle" class="tx">${letters[i]}</text>`;
    })
    .join("");
  return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Mjesečna proizvodnja, ${unit}" focusable="false">${bars}<text x="${(l + pk * bw + bw / 2).toFixed(1)}" y="${(b - (b - 14) - 4).toFixed(1)}" text-anchor="middle" class="tx lb">${dec(max, 0)}</text></svg>`;
}
