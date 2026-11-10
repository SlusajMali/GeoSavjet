// A small outline icon of Montenegro drawn from our own municipality borders (public/data/boundaries.json), one path per opština so the
// selected one can be filled. Equirectangular with a cosine correction, thinned so the whole icon stays under 12 KB of path data.
import type { FeatureCollection, MultiPolygon, Polygon, Position } from "geojson";

export const ICON_W = 100;
const MIN_STEP = 0.45;

interface Fitted {
  height: number;
  paths: Array<{ slug: string; name: string; d: string }>;
}

export function buildIcon(fc: FeatureCollection<Polygon | MultiPolygon, { slug: string; name: string }>): Fitted {
  let w = Infinity, e = -Infinity, s = Infinity, n = -Infinity;
  for (const f of fc.features) {
    const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
    for (const poly of polys) for (const [x, y] of poly[0]) { if (x < w) w = x; if (x > e) e = x; if (y < s) s = y; if (y > n) n = y; }
  }
  const k = Math.cos((((s + n) / 2) * Math.PI) / 180);
  const scale = ICON_W / ((e - w) * k);
  const height = (n - s) * scale;
  const px = (p: Position): [number, number] => [(p[0] - w) * k * scale, (n - p[1]) * scale];
  const paths = fc.features.map((f) => {
    const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
    let d = "";
    for (const poly of polys) {
      const ring = poly[0];
      let last: [number, number] | null = null;
      let part = "";
      ring.forEach((p, i) => {
        const q = px(p);
        if (last && i !== ring.length - 1 && Math.hypot(q[0] - last[0], q[1] - last[1]) < MIN_STEP) return;
        part += `${last ? "L" : "M"}${q[0].toFixed(1)} ${q[1].toFixed(1)}`;
        last = q;
      });
      d += part + "Z";
    }
    return { slug: f.properties.slug, name: f.properties.name, d };
  });
  return { height, paths };
}

/** Inline SVG. The selected opština (slug) is filled with the sun colour; everything else is outline only. */
export function iconSvg(icon: Fitted, selectedSlug: string | null): string {
  const p = icon.paths
    .map((x) => `<path d="${x.d}" class="mi-p${x.slug === selectedSlug ? " sel" : ""}"/>`)
    .join("");
  return `<svg viewBox="-2 -2 ${ICON_W + 4} ${(icon.height + 4).toFixed(1)}" class="mi-svg" role="img" aria-label="Obris Crne Gore s ${icon.paths.length} opština" focusable="false">${p}</svg>`;
}
