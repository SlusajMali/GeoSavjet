// Throwaway: builds a compact hexagon drawing of real kafić scores around central Podgorica for the Figma screen.
// Run: node web/scripts/location-design-data.ts <out.json>
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { cellToBoundary } from "h3-js";
import { scoreMunicipality, topPlaces, type FeatureSet, type LocationConfig } from "../src/analysis/location.ts";
import { explainPlace } from "../src/explain/location.ts";

const dir = fileURLToPath(new URL("../public/data/location/", import.meta.url));
const cfg = JSON.parse(readFileSync(dir + "config.json", "utf-8")) as LocationConfig;
const raw = JSON.parse(readFileSync(dir + "features_r9/podgorica.json", "utf-8"));
const fs: FeatureSet = {
  res: 9, categories: raw.categories, municipalities: raw.municipalities, names: raw.names,
  cells: raw.cells.map((r: [string, number, number, number[], number]) => ({ id: r[0], muni: r[1], pop: r[2], cnt: r[3], roadKm: r[4] })),
};
const muni = fs.municipalities.indexOf("Podgorica");
const scored = scoreMunicipality(fs, cfg, "kafic", muni);
const top = topPlaces(scored, fs, cfg, "kafic", 3);

const W = 928, H = 694;
const lat0 = 42.404, lat1 = 42.466, lonC = 19.25, kx = Math.cos(42.435 * Math.PI / 180);
const spanLat = lat1 - lat0, spanLon = (spanLat * W) / H / kx;
const lon0 = lonC - spanLon / 2;
const px = (lon: number, lat: number): [number, number] => [((lon - lon0) / spanLon) * W, ((lat1 - lat) / spanLat) * H];
const bin = (s: number) => (s >= 80 ? 4 : s >= 60 ? 3 : s >= 40 ? 2 : s >= 20 ? 1 : 0);
const fills = ["#2A5DA8", "#0F86C8", "#3FA9DA", "#FC8A63", "#FED0B5"];
const paths: string[] = ["", "", "", "", ""];
let n = 0;
for (const s of scored) {
  const [la, lo] = [s.lat ?? 0, 0];
  void la; void lo;
}
const centre = (id: string) => { const b = cellToBoundary(id); return [b.reduce((a, p) => a + p[0], 0) / 6, b.reduce((a, p) => a + p[1], 0) / 6] as [number, number]; };
for (const s of scored) {
  const [clat, clon] = centre(s.id);
  if (clat < lat0 || clat > lat1 || clon < lon0 || clon > lon0 + spanLon) continue;
  const pts = cellToBoundary(s.id).map(([la, lo]) => px(lo, la).map((v) => Math.round(v * 10) / 10));
  paths[bin(s.score)] += "M" + pts.map((p) => p.join(" ")).join("L") + "Z";
  n++;
}
const markers = top.map((p, i) => { const [x, y] = px(p.lon, p.lat); return { rank: i + 1, x: Math.round(x), y: Math.round(y), score: p.score }; });
const expl = top.map((p, i) => explainPlace(p, "kafic", cfg.business_types.kafic, "Podgorica", i + 1));
writeFileSync(process.argv[2], JSON.stringify({ W, H, n, fills, paths, markers, expl, top: top.map((p) => ({ score: p.score, people: p.breakdown.peopleInCatchment, comp: p.breakdown.competitors.count, nearest: p.breakdown.competitors.nearestM })) }));
console.log(n, "hexes", markers, paths.map((p) => p.length));
