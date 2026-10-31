// Prints the top 3 places per business type for some municipalities, from the shipped data.
// Run: node web/scripts/location-report.ts [resolution 8|9] [municipality ...]
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { scoreMunicipality, topPlaces, type FeatureSet, type LocationConfig } from "../src/analysis/location.ts";

const dir = fileURLToPath(new URL("../public/data/location/", import.meta.url));
const cfg = JSON.parse(readFileSync(dir + "config.json", "utf-8")) as LocationConfig;
const res = process.argv[2] === "9" ? 9 : 8;
const munis = process.argv.slice(3).length ? process.argv.slice(3) : ["Podgorica", "Budva", "Žabljak"];
const slug = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

for (const m of munis) {
  const file = res === 8 ? dir + "features_r8.json" : dir + `features_r9/${slug(m)}.json`;
  if (!existsSync(file)) { console.log(`no file for ${m} at res ${res}`); continue; }
  const raw = JSON.parse(readFileSync(file, "utf-8"));
  const fs: FeatureSet = {
    res, categories: raw.categories, municipalities: raw.municipalities, names: raw.names,
    cells: raw.cells.map((r: [string, number, number, number[], number]) => ({ id: r[0], muni: r[1], pop: r[2], cnt: r[3], roadKm: r[4] })),
  };
  const idx = fs.municipalities.indexOf(m);
  console.log(`\n=== ${m} (res ${res}) ===`);
  for (const key of Object.keys(cfg.business_types)) {
    const t0 = performance.now();
    const top = topPlaces(scoreMunicipality(fs, cfg, key, idx), fs, cfg, key, 3);
    const ms = Math.round(performance.now() - t0);
    console.log(`-- ${cfg.business_types[key].label} (${ms} ms)`);
    for (const p of top) {
      const b = p.breakdown;
      console.log(`   ${p.score} | ${p.lat.toFixed(4)}, ${p.lon.toFixed(4)} | ljudi ${b.peopleInCatchment} | konkurenti ${b.competitors.count}${b.competitors.nearestM !== null ? ` (najbliži ${b.competitors.nearestM} m)` : ""} | ${p.confidence} (${b.mappedPer1000}/1000)`);
    }
  }
}
