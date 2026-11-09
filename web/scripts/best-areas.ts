// Writes web/public/data/suitability/best.json: for each crop, the municipality with the largest suitable area
// (summary.good_area_ha in the shipped per-municipality summaries). The landing page reads this small table for GEO's tip,
// instead of downloading 161 summary files in the browser. Re-run after every suitability rebuild.
// Run: node web/scripts/best-areas.ts
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { bestByCrop, type AreaSummaryRow } from "../src/analysis/bestarea.ts";

const dir = fileURLToPath(new URL("../public/data/suitability/", import.meta.url));
const index = JSON.parse(readFileSync(dir + "index.json", "utf-8")) as {
  status: string;
  crops: { id: string }[];
  municipalities: { slug: string; name: string }[];
};

const rows: AreaSummaryRow[] = [];
for (const c of index.crops) {
  for (const m of index.municipalities) {
    const f = `${dir}${c.id}/${m.slug}.json`;
    if (!existsSync(f)) continue;
    const j = JSON.parse(readFileSync(f, "utf-8")) as { summary?: { good_area_ha?: number | null } };
    rows.push({ crop: c.id, municipality: m.slug, good_area_ha: j.summary?.good_area_ha });
  }
}

const best = bestByCrop(rows);
const names = Object.fromEntries(index.municipalities.map((m) => [m.slug, m.name]));
const out = {
  note: "procjena: opština s najviše pogodne površine po kulturi, iz summary.good_area_ha; " + index.status,
  best: Object.fromEntries(Object.entries(best).map(([k, v]) => [k, { ...v, name: names[v.municipality] ?? v.municipality }])),
};
writeFileSync(dir + "best.json", JSON.stringify(out) + "\n");
for (const [k, v] of Object.entries(out.best)) console.log(`${k.padEnd(12)} ${v.name.padEnd(14)} ${v.good_area_ha} ha`);
