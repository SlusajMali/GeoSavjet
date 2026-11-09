// GEO, the satellite character. The SVG carries its own styles (wings open and it smiles on hover); this file hands out copies and adds
// the two behaviours that need script: the eyes follow the pointer, a click sends three signal arcs.
import svg from "./geo-sat.svg?raw";

let uid = 0;

/** One inline copy of GEO. `sec` colours the wings (sec-agri, sec-poslovna, sec-solarni, sec-voda, sec-ekoloska). */
export function geoSvg(sec: string): string {
  const n = ++uid;
  return svg
    .replace('class="geo is-idle sec-agri"', `class="geo is-idle ${sec}"`)
    .replace('id="geo-body-clip"', `id="geo-body-clip${n}"`)
    .replace("url(#geo-body-clip)", `url(#geo-body-clip${n})`);
}

export interface TeaserOpts {
  /** wing colour set, see geoSvg */
  sec: string;
  title: string;
  text: string;
  /** small status chip text, for example "uskoro" */
  chip?: string;
  /** satellite width in px, default 150; the page can also set --geo-size on a parent */
  size?: number;
}

/** Shared GEO teaser block (satellite, question, one line, chip). Styled by .geo-teaser in site.css; size comes from --geo-size. */
export function geoTeaserHtml(o: TeaserOpts): string {
  const style = o.size ? ` style="--geo-size:${o.size}px"` : "";
  const chip = o.chip ? `<span class="chip demo">${o.chip}</span>` : "";
  return `<div class="geo-teaser"${style}>${geoSvg(o.sec)}<div class="geo-teaser-t"><b>${o.title}</b><p>${o.text}</p>${chip}</div></div>`;
}

let wired = false;

/** Call once per page. */
export function initGeo(): void {
  if (wired) return;
  wired = true;
  document.addEventListener("pointermove", (e) => {
    // a GEO driven by geo-buddy.ts aims its own eyes inside its frame loop
    document.querySelectorAll<SVGElement>(".geo:not([data-buddy])").forEach((g) => {
      const r = g.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      const d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / 300);
      g.style.setProperty("--lx", ((dx / d) * 7 * k).toFixed(1));
      g.style.setProperty("--ly", ((dy / d) * 5 * k).toFixed(1));
    });
  });
  document.addEventListener("click", (e) => {
    const g = (e.target as Element).closest(".geo");
    if (!g) return;
    g.classList.remove("is-ping");
    void g.getBoundingClientRect();
    g.classList.add("is-ping");
    setTimeout(() => g.classList.remove("is-ping"), 900);
  });
}
