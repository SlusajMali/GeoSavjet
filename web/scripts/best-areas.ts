// Writes <suitability folder>/best.json: for each crop, the municipality with the largest suitable area
// (FAO classes S1 + S2 of the model v2 summaries: s1_area_ha + s2_area_ha; a folder without <slug>.class.bin.gz or those
// two summary fields is refused with an error, there is no score cut as a fallback) and a short list of facts for GEO's rotating tip
// (largest area, best mean score of the good land, largest share of the municipality, north and coast alternatives).
// Land area and mean score come from the score grids (<slug>.bin.gz: uint8 0..100, 255 = outside the municipality).
// The landing page reads this small table instead of downloading 161 summaries and grids. Re-run after every suitability rebuild.
// Run: node web/scripts/best-areas.ts [folder]   (default web/public/data/suitability-v2, the v2 build)
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { resolve, sep } from "node:path";
import { bestByCrop, cropFacts, type CropMuniRow } from "../src/analysis/bestarea.ts";

function fail(msg: string): never {
  console.error(`best-areas: ${msg}`);
  process.exit(1);
}

const arg = process.argv[2];
const dir = arg ? resolve(arg) + sep : fileURLToPath(new URL("../public/data/suitability-v2/", import.meta.url));
const index = JSON.parse(readFileSync(dir + "index.json", "utf-8")) as {
  status: string;
  crops: { id: string; region: "north" | "south" | "all" }[];
  municipalities: { slug: string; name: string }[];
};

const rows: CropMuniRow[] = [];
for (const c of index.crops) {
  for (const m of index.municipalities) {
    const f = `${dir}${c.id}/${m.slug}`;
    if (!existsSync(f + ".json") || !existsSync(f + ".bin.gz")) continue;
    const j = JSON.parse(readFileSync(f + ".json", "utf-8")) as {
      cell_m: number;
      summary?: { s1_area_ha?: number | null; s2_area_ha?: number | null };
    };
    const grid = gunzipSync(readFileSync(f + ".bin.gz"));
    // the class file (worst factor counts too) decides which cells are S1/S2; the score alone cannot tell
    if (!existsSync(f + ".class.bin.gz")) fail(`${f}.class.bin.gz is missing: not a model v2 build (no score >= 50 fallback)`);
    const cls = gunzipSync(readFileSync(f + ".class.bin.gz"));
    if (cls.length !== grid.length) fail(`${f}.class.bin.gz has ${cls.length} cells, ${f}.bin.gz has ${grid.length}`);
    let land = 0, good = 0, sum = 0;
    for (let i = 0; i < grid.length; i++) {
      const v = grid[i];
      if (v === 255) continue;
      land++;
      if (cls[i] === 1 || cls[i] === 2) { good++; sum += v; }
    }
    const s = j.summary;
    if (s?.s1_area_ha == null || s.s2_area_ha == null) fail(`${f}.json has no summary.s1_area_ha / s2_area_ha: not a model v2 build`);
    const suitable = Math.round((s.s1_area_ha + s.s2_area_ha) * 100) / 100;
    const cellHa = (j.cell_m * j.cell_m) / 10000;
    rows.push({
      crop: c.id,
      municipality: m.slug,
      good_area_ha: suitable,
      land_ha: Math.round(land * cellHa * 100) / 100,
      good_mean_score: good ? sum / good : null,
    });
  }
}

const names = Object.fromEntries(index.municipalities.map((m) => [m.slug, m.name]));
const best = bestByCrop(rows);
const facts = cropFacts(rows, Object.fromEntries(index.crops.map((c) => [c.id, c.region])));
const out = {
  note:
    "procjena: po kulturi opština s najviše pogodne površine (best) i nekoliko činjenica za GEO savjet (facts: largest, score = prosječna ocjena pogodnih ćelija, share = % površine opštine, north, coast, second = druga po površini kad sve ostale navode istu opštinu); " +
    index.status,
  best: Object.fromEntries(Object.entries(best).map(([k, v]) => [k, { ...v, name: names[v.municipality] ?? v.municipality }])),
  facts: Object.fromEntries(
    Object.entries(facts).map(([k, list]) => [k, list.map((f) => ({ ...f, name: names[f.municipality] ?? f.municipality }))]),
  ),
};
writeFileSync(dir + "best.json", JSON.stringify(out) + "\n");
for (const [k, list] of Object.entries(out.facts)) {
  console.log(k);
  for (const f of list) console.log(`  ${f.kind.padEnd(8)} ${f.name.padEnd(14)} ${f.value}`);
}
