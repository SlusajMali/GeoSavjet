// Benchmarks and leave-one-out validation for Poslovna lokacija. Runs the SAME model as the website
// (web/src/analysis/location.ts) on the prepared res-9 files of all 25 opština.
//
// Run from the repository root (Node 24 strips the types itself):
//   node data-prep/scripts/20_validate_location.ts
// Writes web/public/data/location/benchmarks.json and web/public/data/location/validation.json.
//
// 1. Benchmark per type = median measured number of the existing places of that type in Montenegro, each measured as if it
//    were new (itself removed from the competitors). 50 points on the site = this median.
// 2. Leave-one-out hit rate: share of existing places whose cell ranks in the top 20 % of the eligible cells of its opština
//    (chance = 20 %); mean percentile = AUC against a random eligible cell. Places in a cell the rules exclude count as misses.
// 3. Distance-decay sensitivity: the same test for beta 1, 1.5, 2, 2.5, 3 (information only; the config keeps the
//    literature value, it is not tuned on this data).
// 4. Schools: share of children 6-14 that live within the cover distance of a primary school, and the median number of such
//    children per existing school (the benchmark of the coverage model).
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { decodeFeatures, leaveOneOut, type LocationConfig, type RawFeatures } from "../../web/src/analysis/location.ts";

const root = new URL("../../", import.meta.url);
// h3-js lives in web/node_modules
const { cellToLatLng } = createRequire(new URL("web/package.json", root))("h3-js") as typeof import("h3-js");
const dir = new URL("web/public/data/location/", root);
const cfg = JSON.parse(readFileSync(new URL("config.json", dir), "utf-8")) as LocationConfig;
const r8 = JSON.parse(readFileSync(new URL("features_r8.json", dir), "utf-8")) as RawFeatures;
const slugs = r8.slugs;
const sets = slugs.map((s, m) => ({ m, name: r8.municipalities[m], fs: decodeFeatures(JSON.parse(readFileSync(new URL(`features_r9/${s}.json`, dir), "utf-8")) as RawFeatures) }));

const median = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y);
  if (!s.length) return 0;
  const h = s.length >> 1;
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
};
const round = (x: number, d = 3) => Math.round(x * 10 ** d) / 10 ** d;

const UNIT: Record<string, string> = {
  huff: "stanovnika koji bi izabrali ovo mjesto (Huff, samo stanovnici)",
  coverage: "djece 6-14 bez osnovne škole u 4 km",
};
const unitOf = (model: string, minutes?: number) => (model === "reach" ? `adresa za dostavu (radnje i restorani, OSM) do ${minutes ?? 30} min vožnje` : UNIT[model]);

const benchmarks: Record<string, { median: number; n: number; unit: string; model: string }> = {};
const validation: Record<string, unknown> = {};

for (const [key, t] of Object.entries(cfg.business_types)) {
  if (t.model === "coverage") continue;
  const all: Array<{ value: number; percentile: number; excluded: boolean; muni: string }> = [];
  const perMuni: Record<string, { n: number; hits: number }> = {};
  for (const { m, name, fs } of sets) {
    const r = leaveOneOut(fs, cfg, key, m);
    for (const p of r.places) all.push({ ...p, muni: name });
    perMuni[name] = { n: r.places.length, hits: r.places.filter((p) => !p.excluded && p.percentile >= 0.8).length };
  }
  const ok = all.filter((p) => !p.excluded);
  const med = median(ok.map((p) => p.value));
  benchmarks[key] = { median: round(med, 1), n: ok.length, unit: unitOf(t.model, t.reach_minutes), model: t.model };
  const hits = all.filter((p) => !p.excluded && p.percentile >= 0.8).length;
  const entry: Record<string, unknown> = {
    label: t.label,
    places: all.length,
    excluded_by_rules: all.length - ok.length,
    hit_rate_top20: round(all.length ? hits / all.length : 0),
    chance: 0.2,
    mean_percentile_auc: round(all.length ? all.reduce((a, p) => a + p.percentile, 0) / all.length : 0),
    per_opstina: perMuni,
  };
  if (t.model === "huff") {
    const byBeta: Record<string, number> = {};
    for (const beta of [1, 1.5, 2, 2.5, 3]) {
      const c2: LocationConfig = { ...cfg, business_types: { ...cfg.business_types, [key]: { ...t, beta } } };
      let n = 0, h = 0;
      for (const { m, fs } of sets) {
        const r = leaveOneOut(fs, c2, key, m);
        n += r.places.length;
        h += r.places.filter((p) => !p.excluded && p.percentile >= 0.8).length;
      }
      byBeta[String(beta)] = round(n ? h / n : 0);
    }
    entry.hit_rate_by_beta = byBeta;
    entry.beta_used = t.beta;
  }
  if (t.model === "reach") {
    // which drive time separates existing courier/post places from other eligible cells better (measured, not chosen by taste)
    const byMin: Record<string, { hit_rate_top20: number; mean_percentile_auc: number; median: number; n: number }> = {};
    for (const minutes of [15, 30] as const) {
      const c2: LocationConfig = { ...cfg, business_types: { ...cfg.business_types, [key]: { ...t, reach_minutes: minutes } } };
      const ps: Array<{ value: number; percentile: number; excluded: boolean }> = [];
      for (const { m, fs } of sets) ps.push(...leaveOneOut(fs, c2, key, m).places);
      const okp = ps.filter((p) => !p.excluded);
      byMin[String(minutes)] = {
        hit_rate_top20: round(ps.length ? ps.filter((p) => !p.excluded && p.percentile >= 0.8).length / ps.length : 0),
        mean_percentile_auc: round(ps.length ? ps.reduce((a, p) => a + p.percentile, 0) / ps.length : 0),
        median: round(median(okp.map((p) => p.value)), 1),
        n: okp.length,
      };
      const okAuc = okp.length ? okp.reduce((a, p) => a + p.percentile, 0) / okp.length : 0;
      (byMin[String(minutes)] as Record<string, number>).mean_percentile_eligible_only = round(okAuc);
    }
    entry.by_minutes = byMin;
    entry.minutes_used = t.reach_minutes ?? 30;
  }
  validation[key] = entry;
  console.log(`${key.padEnd(14)} places ${String(all.length).padStart(4)}  excluded ${String(all.length - ok.length).padStart(3)}  hit ${(entry.hit_rate_top20 as number).toFixed(3)}  AUC ${(entry.mean_percentile_auc as number).toFixed(3)}  median ${med.toFixed(0)}${entry.hit_rate_by_beta ? "  by beta " + JSON.stringify(entry.hit_rate_by_beta) : ""}${entry.by_minutes ? "  by minutes " + JSON.stringify(entry.by_minutes) : ""}`);
}

// schools: coverage share and children per existing school
{
  const key = Object.keys(cfg.business_types).find((k) => cfg.business_types[k].model === "coverage")!;
  const t = cfg.business_types[key];
  const R = t.cover_m ?? 4000;
  const pts = JSON.parse(readFileSync(new URL("points.json", dir), "utf-8")) as { points: Record<string, Array<[number, number, string | null]>> };
  const schools = pts.points.primary_school ?? [];
  const kx = 111320 * Math.cos((42.7 * Math.PI) / 180), ky = 110574;
  const perSchool = new Array(schools.length).fill(0);
  let covered = 0, total = 0;
  const byMuni: Record<string, number> = {};
  for (const { m, name, fs } of sets) {
    let c = 0, tot = 0;
    for (const cell of fs.cells) {
      if (cell.muni !== m || cell.kids <= 0) continue;
      tot += cell.kids;
      const [la, lo] = cellToLatLng(cell.id);
      let best = -1, bd = Infinity;
      schools.forEach(([slo, sla], i) => { const d = Math.hypot((slo - lo) * kx, (sla - la) * ky); if (d < bd) { bd = d; best = i; } });
      if (bd <= R) { c += cell.kids; perSchool[best] += cell.kids; }
    }
    covered += c; total += tot;
    byMuni[name] = round(tot ? c / tot : 0);
  }
  const med = median(perSchool.filter((x) => x > 0));
  benchmarks[key] = { median: round(med, 1), n: perSchool.filter((x) => x > 0).length, unit: UNIT.coverage, model: "coverage" };
  validation[key] = { label: t.label, primary_schools: schools.length, children_6_14: Math.round(total), covered_share: round(covered / total), cover_m: R, covered_share_by_opstina: byMuni, median_children_per_school: round(med, 1) };
  console.log(`${key.padEnd(14)} schools ${schools.length}, children covered within ${R} m: ${(100 * covered / total).toFixed(1)} %, median children per school ${med.toFixed(0)}`);
}

const built = new Date().toISOString().slice(0, 10);
writeFileSync(new URL("benchmarks.json", dir), JSON.stringify({ built, note: "median of existing Montenegrin places of each type, each measured as if it were new; 50 points = this median", types: benchmarks }, null, 1));
writeFileSync(new URL("validation.json", dir), JSON.stringify({ built, method: "leave-one-out on OpenStreetMap places, res-9 cells of all 25 opština; hit = cell in the top 20 % of eligible cells of its opština (chance 20 %); mean percentile = AUC against a random eligible cell", types: validation }, null, 1));
console.log("wrote benchmarks.json and validation.json");
