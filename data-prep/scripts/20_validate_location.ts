// Leave-one-out validation of Poslovna lokacija against a population-only baseline. Runs the SAME model as the website
// (web/src/analysis/location.ts) on the prepared res-9 files of all 25 opština, with the official supply of supply.json added.
//
// Run from the repository root (Node 24 strips the types itself):
//   node data-prep/scripts/20_validate_location.ts
// Writes web/public/data/location/validation.json (read by the page and by racun.html) and docs/reports/poslovna-validation-2026-11.md.
//
// For every real place of a type: take it out, measure its cell as if it were new, and rank that number among the eligible cells
// of its opština. Hit = top 20 % (chance 20 %). The baseline ranks the same cells by residents within 1.6 km only. A type is kept
// as "procjena" only when its hit rate beats the baseline; otherwise the page labels it "demo". Density types (kafić, restoran,
// market) stay demo in any case: there is no official list to check OSM against and no data on money.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { addSupply, decodeFeatures, leaveOneOut, type LocationConfig, type RawFeatures, type Supply } from "../../web/src/analysis/location.ts";

const root = new URL("../../", import.meta.url);
const dir = new URL("web/public/data/location/", root);
const read = (f: string) => JSON.parse(readFileSync(new URL(f, dir), "utf-8"));
const supply = read("supply.json") as Supply;
const cfg: LocationConfig = { ...(read("config.json") as LocationConfig), supply };
const r8 = read("features_r8.json") as RawFeatures;
const sets = r8.slugs.map((s, m) => ({ m, name: r8.municipalities[m], fs: addSupply(decodeFeatures(read(`features_r9/${s}.json`) as RawFeatures), supply) }));

const COAST = new Set(["Herceg Novi", "Kotor", "Tivat", "Budva", "Bar", "Ulcinj"]);
const groupOf = (name: string) => (name === "Podgorica" ? "podgorica" : COAST.has(name) ? "primorje" : "ostalo");
const round = (x: number, d = 3) => Math.round(x * 10 ** d) / 10 ** d;

interface Acc { n: number; hits: number; baseHits: number }
const acc = (): Acc => ({ n: 0, hits: 0, baseHits: 0 });
const types: Record<string, unknown> = {};
const rows: string[] = [];

for (const [key, t] of Object.entries(cfg.business_types)) {
  const total = acc();
  let excluded = 0, auc = 0, baseAuc = 0;
  const perMuni: Record<string, Acc> = {};
  const groups: Record<string, Acc> = { podgorica: acc(), primorje: acc(), ostalo: acc() };
  for (const { m, name, fs } of sets) {
    const r = leaveOneOut(fs, cfg, key, m);
    const a = (perMuni[name] = acc());
    for (const p of r.places) {
      for (const x of [total, a, groups[groupOf(name)]]) {
        x.n++;
        if (!p.excluded && p.percentile >= 0.8) x.hits++;
        if (!p.excluded && p.baselinePercentile >= 0.8) x.baseHits++;
      }
      if (p.excluded) excluded++;
      auc += p.percentile;
      baseAuc += p.baselinePercentile;
    }
  }
  const rate = (x: Acc, h: number) => (x.n ? round(h / x.n) : 0);
  const hit = rate(total, total.hits), base = rate(total, total.baseHits);
  const beats = hit > base;
  const status = beats && t.model === "e2sfca" ? "procjena" : "demo";
  types[key] = {
    label: t.label,
    model: t.model,
    places: total.n,
    excluded_cells: excluded,
    hit_rate_top20: hit,
    baseline_hit_rate_top20: base,
    chance: 0.2,
    mean_percentile_auc: round(total.n ? auc / total.n : 0),
    baseline_mean_percentile_auc: round(total.n ? baseAuc / total.n : 0),
    beats_baseline: beats,
    status,
    by_group: Object.fromEntries(Object.entries(groups).map(([g, x]) => [g, { n: x.n, hit_rate_top20: rate(x, x.hits), baseline_hit_rate_top20: rate(x, x.baseHits) }])),
    per_opstina: perMuni,
  };
  rows.push(`| ${t.label} | ${t.model === "e2sfca" ? "E2SFCA" : "gustina"} | ${total.n} | ${(100 * hit).toFixed(1)} % | ${(100 * base).toFixed(1)} % | ${beats ? "da" : "ne"} | ${status} |`);
  console.log(`${key.padEnd(10)} places ${String(total.n).padStart(4)}  excluded ${String(excluded).padStart(3)}  hit ${hit.toFixed(3)}  baseline ${base.toFixed(3)}  ${status}`);
}

const built = new Date().toISOString().slice(0, 10);
const method = "leave-one-out on real places (OpenStreetMap plus Montefarm), res-9 cells of all 25 opštine; hit = cell in the top 20 % of the eligible cells of its opština (chance 20 %); baseline = the same cells ranked by residents within 1.6 km only; mean percentile = AUC against a random eligible cell; the completeness gate is off here";
writeFileSync(new URL("validation.json", dir), JSON.stringify({ built, method, types }, null, 1));

const groupRows = Object.entries(types).map(([, v]) => {
  const x = v as { label: string; by_group: Record<string, { n: number; hit_rate_top20: number; baseline_hit_rate_top20: number }> };
  const g = (k: string) => `${(100 * x.by_group[k].hit_rate_top20).toFixed(0)} / ${(100 * x.by_group[k].baseline_hit_rate_top20).toFixed(0)} % (${x.by_group[k].n})`;
  return `| ${x.label} | ${g("podgorica")} | ${g("primorje")} | ${g("ostalo")} |`;
});
const report = `# Poslovna lokacija: validation against the population baseline (${built})

Built by \`data-prep/scripts/20_validate_location.ts\` from the shipped files; numbers also in \`web/public/data/location/validation.json\`.

Method: ${method}.

| Type | Model | Real places | Hit rate, model | Hit rate, baseline | Beats baseline | Shown as |
|---|---|---|---|---|---|---|
${rows.join("\n")}

By town type, model / baseline hit rate (places):

| Type | Podgorica | Primorje | Ostalo |
|---|---|---|---|
${groupRows.join("\n")}

Reading: a hit rate above the baseline means the model points at the cells where real places stand more often than a plain
count of residents does. An under-served map (E2SFCA) is built to point at cells with FEW places per resident, so it is expected
to find fewer of the existing places than the baseline; when it does not beat the baseline the page shows the type as demo,
as agreed. Density types (kafić, restoran, market) are demo in any case: there is no free data on spending, footfall or rent.

Limits: OSM is incomplete (see supply.json completeness); population per cell is an estimate (census 2023 spread by GHSL);
distances are straight lines; leave-one-out keeps the neighbours of each place, so it is not a spatial hold-out.
`;
mkdirSync(new URL("docs/reports/", root), { recursive: true });
writeFileSync(new URL("docs/reports/poslovna-validation-2026-11.md", root), report);
console.log("wrote validation.json and docs/reports/poslovna-validation-2026-11.md");
