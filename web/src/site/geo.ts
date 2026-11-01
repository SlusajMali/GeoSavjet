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

let wired = false;

/** Call once per page. */
export function initGeo(): void {
  if (wired) return;
  wired = true;
  document.addEventListener("pointermove", (e) => {
    document.querySelectorAll<SVGElement>(".geo").forEach((g) => {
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
