// The two charts of the Ekološka story, drawn by hand (no chart library, one colour per meaning).

/** Skadar water area, monthly median, Oct 2023 to Sep 2026, km2 (our own Sentinel-2 frame, web/public/data/water/series/skadarsko.json) */
const SKADAR = [214.6, 227.9, 223.1, 223.7, 223.9, 222.8, 221.9, 218.9, 214.3, 214.2, 213.6, 216.7, 218.7, 219.9, 222.9, 223.7, 223.2, 223.1, 222.4, 218.0, 214.5, 213.7, 213.0, 213.2, 215.9, 219.0, 222.1, 225.6, 224.5, 223.4, 221.8, 217.1, 213.7, 212.9, 212.5, 212.8];

export function drawSkadar(sk: SVGElement | null) {
  if (!sk) return;
  const v = SKADAR;
  const WW = 440, HC = 176, lo = 210, hi = 230, X = (i: number) => (i / (v.length - 1)) * WW, Y = (a: number) => 8 + HC - ((a - lo) / (hi - lo)) * HC;
  let g = "";
  [212, 220, 228].forEach((a) => (g += `<line x1="0" x2="${WW}" y1="${Y(a)}" y2="${Y(a)}" stroke="#14352A" stroke-opacity=".18"/><text x="${WW + 8}" y="${Y(a) + 4}" font-size="13" fill="#14352A">${a}</text>`));
  ([["2024.", 3], ["2025.", 15], ["2026.", 27]] as const).forEach(([l, i]) => (g += `<text x="${X(i)}" y="${HC + 32}" font-size="13" fill="#14352A">${l}</text>`));
  const d = "M" + v.map((a, i) => X(i).toFixed(1) + " " + Y(a).toFixed(1)).join("L");
  sk.innerHTML = g + `<path class="skl" d="${d}" fill="none" stroke="#2D6C86" stroke-width="3" stroke-linejoin="round"/><circle cx="${X(35)}" cy="${Y(v[35])}" r="5" fill="#2D6C86"/><text x="${X(35) - 78}" y="${Y(v[35]) + 32}" font-size="14" font-weight="600" fill="#14352A">212,8 km²</text>`;
}

/** Deviation of the mean annual temperature from 1961-1990, per decade, degrees C (HMZ via the Fourth National Report on Climate, table 48) */
const DECADES: [string, number][] = [["1961–70", 0.14], ["1971–80", -0.23], ["1981–90", 0.09], ["1991–00", 0.56], ["2001–10", 1.1], ["2011–20", 1.7], ["2021–23", 2.02]];

export function drawBars(el: HTMLElement | null) {
  if (!el) return;
  const sc = 62;
  let h = '<div class="zero"></div>';
  DECADES.forEach(([l, v], k) => {
    const x = k * 72 + 6, hh = Math.abs(v) * sc;
    h += `<div class="bar ${v < 0 ? "neg" : "pos"}" style="left:${x}px;height:${hh}px;background:${v < 0 ? "#8FA67A" : v > 1 ? "#7A2230" : "#B5707A"};transition-delay:${k * 90}ms"><span>${(v > 0 ? "+" : "") + String(v).replace(".", ",")}</span></div><div style="position:absolute;left:${x - 10}px;top:262px;width:72px;text-align:center;font-size:13px;color:#3d4a3f">${l}</div>`;
  });
  el.innerHTML = h;
}
