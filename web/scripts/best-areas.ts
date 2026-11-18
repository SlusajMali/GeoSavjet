// Writes web/public/data/suitability/best.json: for each crop, the municipality with the largest suitable area
// (summary.good_area_ha in the shipped per-municipality summaries) and a short list of facts for GEO's rotating tip
// (largest area, best mean score of the good land, largest share of the municipality, north and coast alternatives).
// Land area and mean score come from the score grids (<slug>.bin.gz: uint8 0..100, 255 = outside the municipality).
// The landing page reads this small table instead of downloading 161 summaries and grids. Re-run after every suitability rebuild.
// Run: node web/scripts/best-areas.ts
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { bestByCrop, cropFacts, type CropMuniRow } from "../src/analysis/bestarea.ts";

/** Same cut as GOOD_THRESHOLD in data-prep/geosavjet/zones.py (the grid stores rounded scores). */
const GOOD = 60;

const dir = fileURLToPath(new URL("../public/data/suitability/", import.meta.url));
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
    const j = JSON.parse(readFileSync(f + ".json", "utf-8")) as { cell_m: number; summary?: { good_area_ha?: number | null } };
    const grid = gunzipSync(readFileSync(f + ".bin.gz"));
    let land = 0, good = 0, sum = 0;
    for (const v of grid) {
      if (v === 255) continue;
      land++;
      if (v >= GOOD) { good++; sum += v; }
    }
    const cellHa = (j.cell_m * j.cell_m) / 10000;
    rows.push({
      crop: c.id,
      municipality: m.slug,
      good_area_ha: j.summary?.good_area_ha,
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
