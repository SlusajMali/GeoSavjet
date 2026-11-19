// Validation of Poslovna lokacija against two baselines, and the fit of the presence model (kafić, restoran, market).
// Runs the SAME maths as the website (web/src/analysis/location.ts) on the prepared res-9 files of all 25 opštine, with the
// official supply of supply.json and the street-network fields of streets_r9/ added.
//
// Run from the repository root (Node 24 strips the types itself):
//   node data-prep/scripts/20_validate_location.ts
// Writes web/public/data/location/validation.json and presence.json (both read by the page and by racun.html) and
// docs/reports/poslovna-validation-2026-11.md.
//
// Hit = the cell of a real place ranks in the top 20 % of the eligible cells of its opština (chance 20 %). Two baselines rank
// the same eligible cells: residents within 1.6 km (modelled population) and mapped OSM buildings (a real count; the better of
// 800 m and 1.6 km is used, so the bar is the harder one).
//   e2sfca, density: leave-one-out (each place taken out of the supply, its cell measured as if new). Unchanged rule: procjena
//                    only for e2sfca types that beat the residents baseline.
//   presence:        leave-one-block-out (spatial block cross-validation, Roberts et al. 2017, Ecography 40, 913-929): the
//                    logistic model is fitted on the other blocks and ranks the cells of the held-out one. A block is one opština,
//                    except Podgorica, Tuzi and Zeta, which share one block (they were one opština until 2018 and 2022 and their
//                    towns touch, so a buffer between them would cut the capital in two). procjena only when it clearly beats both
//                    baselines: the 95 % cluster-bootstrap interval of (model - baseline) is above 0 for each, at least 5 points
//                    higher pooled hit rate than the better one, a higher mean percentile than both, and not below the better
//                    baseline in at least 2 of the 3 town groups. E2SFCA with the same competitors ("residents minus competitors")
//                    is reported as context only: it points away from existing places by design, so beating it proves nothing.
//                    Ablations (no other places nearby; no other places and no building counts) are reported, not used in the rule.
//   e2sfca:          procjena only when the 95 % cluster-bootstrap interval of (model - residents) is above 0.
//   Percentiles use mid-ranks (ties share the middle), for the model and the baselines alike.
//   škola runs on res 8 (whole country), like the site: its 4 km E2SFCA needs 8 km of data around an opština.
import { readFileSync, writeFileSync as writeRaw, mkdirSync, renameSync } from "node:fs";
/** temp file + rename, so a crash never leaves half a JSON file for the site */
const writeFileSync = (f: URL, text: string) => { const tmp = new URL(f.href + ".tmp"); writeRaw(tmp, text); renameSync(tmp, f); };
import {
  PRESENCE_FEATURES, addStreets, addSupply, baselineValue, buildingsWithin, decodeFeatures, fitLogit, leaveOneOut, presenceParts,
  presenceVector, scoreMunicipality, type LocationConfig, type PresenceFit, type RawFeatures, type Streets, type Supply,
} from "../../web/src/analysis/location.ts";

const root = new URL("../../", import.meta.url);
const dir = new URL("web/public/data/location/", root);
const read = (f: string) => JSON.parse(readFileSync(new URL(f, dir), "utf-8"));
const supply = read("supply.json") as Supply;
const cfg: LocationConfig = { ...(read("config.json") as LocationConfig), supply };
const r8 = read("features_r8.json") as RawFeatures;
const r8fs = addSupply(decodeFeatures(r8), supply);
const sets = r8.slugs.map((s, m) => ({
  m, name: r8.municipalities[m],
  fs: addStreets(addSupply(decodeFeatures(read(`features_r9/${s}.json`) as RawFeatures), supply), read(`streets_r9/${s}.json`) as Streets),
}));

const COAST = new Set(["Herceg Novi", "Kotor", "Tivat", "Budva", "Bar", "Ulcinj"]);
const GROUPS = ["podgorica", "primorje", "ostalo"] as const;
const groupOf = (name: string) => (name === "Podgorica" ? "podgorica" : COAST.has(name) ? "primorje" : "ostalo");
const round = (x: number, d = 3) => Math.round(x * 10 ** d) / 10 ** d;
const pct = (x: number) => `${(100 * x).toFixed(1)} %`;
/** mid-rank share of `arr` (sorted) below v: values equal to v count half, so ties favour no ranking */
const rankIn = (arr: number[], v: number) => {
  const bound = (strict: boolean) => {
    let lo = 0, hi = arr.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (strict ? arr[mid] < v : arr[mid] <= v) lo = mid + 1; else hi = mid; }
    return lo;
  };
  return arr.length ? (bound(true) + bound(false)) / 2 / arr.length : 0;
};
const BLOCK = (name: string) => (["Podgorica", "Tuzi", "Zeta"].includes(name) ? "Podgorica+Tuzi+Zeta" : name);
/** 95 % cluster-bootstrap interval of the pooled hit-rate difference a - b, resampling whole blocks (2000 draws).
 *  Seeded from `label` (type and baseline), so an interval never depends on which types ran before it. */
function bootstrap(hits: Hit[], a: (h: Hit) => number, b: (h: Hit) => number, label: string): [number, number] {
  let seed = 20261119;
  for (const ch of label) seed = (seed * 31 + ch.charCodeAt(0)) % 2147483647;
  if (seed <= 0) seed += 2147483646;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const blocks = new Map<string, [number, number, number]>();
  for (const h of hits) {
    const k = BLOCK(h.muni), r = blocks.get(k) ?? [0, 0, 0];
    r[0] += 1; r[1] += a(h) >= 0.8 ? 1 : 0; r[2] += b(h) >= 0.8 ? 1 : 0;
    blocks.set(k, r);
  }
  const rows = [...blocks.values()], d: number[] = [];
  for (let i = 0; i < 2000; i++) {
    let n = 0, x = 0, y = 0;
    for (let j = 0; j < rows.length; j++) { const r = rows[Math.floor(rnd() * rows.length)]; n += r[0]; x += r[1]; y += r[2]; }
    d.push(n ? (x - y) / n : 0);
  }
  d.sort((p, q) => p - q);
  return [d[Math.floor(0.025 * d.length)], d[Math.floor(0.975 * d.length)]];
}
/** leave-one-block-out percentiles of every eligible cell per opština; `drop` zeroes features (ablation) */
function crossValidate(muniData: MuniData[], drop: number[] = []): Map<string, Map<string, number>> {
  const mask = (x: number[]) => (drop.length ? x.map((v, i) => (drop.includes(i) ? 0 : v)) : x);
  const out = new Map<string, Map<string, number>>();
  for (const block of new Set(muniData.map((d) => BLOCK(d.name)))) {
    const X: number[][] = [], y: number[] = [];
    for (const d of muniData) if (BLOCK(d.name) !== block) { X.push(...d.X.map(mask)); y.push(...d.y); }
    const fit = fitLogit(X, y);
    for (const d of muniData) {
      if (BLOCK(d.name) !== block) continue;
      const pred = d.X.map((x) => presenceParts(fit, mask(x)).value);
      const ps = sorted(pred);
      out.set(d.name, new Map(d.ids.map((id, i) => [id, rankIn(ps, pred[i])])));
    }
  }
  return out;
}
const ABLATIONS: Array<[string, number[]]> = [
  ["no_other_places", [PRESENCE_FEATURES.indexOf("other400")]],
  ["no_other_places_no_buildings", ["other400", "bld400", "bld1600"].map((f) => PRESENCE_FEATURES.indexOf(f as (typeof PRESENCE_FEATURES)[number]))],
];
const sorted = (a: number[]) => [...a].sort((x, y) => x - y);

/** one real place: the model percentile and the baseline percentiles of its cell (0 when the cell is excluded; e2 only for presence types) */
interface Hit { muni: string; id: string; excluded: boolean; model: number; res: number; b800: number; b1600: number; e2: number }

interface MuniData { name: string; ids: string[]; X: number[][]; y: number[]; counts: number[]; excludedPlaces: number }

/** Eligible cells of one opština with their places, features (presence) and baseline ranks of every real place. */
function prepare(key: string, m: number, fs: (typeof sets)[number]["fs"], withX: boolean) {
  const t = cfg.business_types[key];
  const cats = Object.keys(t.competitors).map((c) => fs.categories.indexOf(c));
  const scored = scoreMunicipality(fs, cfg, key, m, false);
  const ok = scored.filter((s) => !s.excluded.length);
  const res = sorted(ok.map((s) => baselineValue(fs, s.id)));
  const b800 = sorted(ok.map((s) => buildingsWithin(fs, s.id, 800)));
  const b1600 = sorted(ok.map((s) => buildingsWithin(fs, s.id, 1600)));
  const idx = new Map(fs.cells.map((c, i) => [c.id, i]));
  const placesIn = (id: string) => cats.reduce((a, ci) => a + (ci >= 0 ? fs.cells[idx.get(id)!].cnt[ci] : 0), 0);
  const base: Array<{ id: string; n: number; excluded: boolean; res: number; b800: number; b1600: number }> = [];
  for (const s of scored) {
    const n = placesIn(s.id);
    if (n <= 0) continue;
    const ex = s.excluded.length > 0;
    base.push({
      id: s.id, n, excluded: ex,
      res: ex ? 0 : rankIn(res, baselineValue(fs, s.id)),
      b800: ex ? 0 : rankIn(b800, buildingsWithin(fs, s.id, 800)),
      b1600: ex ? 0 : rankIn(b1600, buildingsWithin(fs, s.id, 1600)),
    });
  }
  const data: MuniData = {
    name: sets[m].name,
    ids: ok.map((s) => s.id),
    X: withX ? ok.map((s) => presenceVector(fs, t, idx.get(s.id)!)) : [],
    y: ok.map((s) => (placesIn(s.id) > 0 ? 1 : 0)),
    counts: ok.map((s) => placesIn(s.id)),
    excludedPlaces: base.filter((b) => b.excluded).reduce((a, b) => a + b.n, 0),
  };
  return { data, base };
}

const types: Record<string, unknown> = {};
const fits: Record<string, PresenceFit> = {};
const rows: string[] = [];
const groupRows: string[] = [];
const muniRows: string[] = [];
const coefRows: string[] = [];
const ciRows: string[] = [];

for (const [key, t] of Object.entries(cfg.business_types)) {
  const presence = t.model === "presence";
  const hits: Hit[] = [];
  const muniData: MuniData[] = [];
  const cfgE2: LocationConfig = { ...cfg, business_types: { ...cfg.business_types, [key]: { ...t, model: "e2sfca" } } };
  for (const { m, name, fs: fs9 } of sets) {
    const fs = t.max_res === 8 ? r8fs : fs9;
    const { data, base } = prepare(key, m, fs, presence);
    muniData.push(data);
    const loo = (c: LocationConfig) => new Map(leaveOneOut(fs, c, key, m).places.map((p) => [p.id, p.percentile]));
    const model = presence ? new Map<string, number>() : loo(cfg);
    const e2 = presence ? loo(cfgE2) : new Map<string, number>();
    for (const b of base) for (let k = 0; k < b.n; k++) hits.push({ muni: name, id: b.id, excluded: b.excluded, model: b.excluded ? 0 : model.get(b.id) ?? 0, res: b.res, b800: b.b800, b1600: b.b1600, e2: b.excluded ? 0 : e2.get(b.id) ?? 0 });
  }
  const ablation: Record<string, number> = {};
  if (presence) {
    const cv = crossValidate(muniData);
    for (const h of hits) h.model = h.excluded ? 0 : cv.get(h.muni)?.get(h.id) ?? 0;
    for (const [name, drop] of ABLATIONS) {
      const a = crossValidate(muniData, drop);
      ablation[name] = round(hits.filter((h) => !h.excluded && (a.get(h.muni)?.get(h.id) ?? 0) >= 0.8).length / hits.length);
    }
    const X: number[][] = [], y: number[] = [];
    for (const d of muniData) { X.push(...d.X); y.push(...d.y); }
    fits[key] = fitLogit(X, y);
  }
  // hit rates
  const rate = (f: (h: Hit) => number, sel: Hit[] = hits) => (sel.length ? sel.filter((h) => f(h) >= 0.8).length / sel.length : 0);
  const mean = (f: (h: Hit) => number, sel: Hit[] = hits) => (sel.length ? sel.reduce((a, h) => a + f(h), 0) / sel.length : 0);
  const b800 = rate((h) => h.b800), b1600 = rate((h) => h.b1600);
  const bldKey: "b800" | "b1600" = b1600 >= b800 ? "b1600" : "b800";
  const bld = (h: Hit) => h[bldKey];
  const hit = rate((h) => h.model), res = rate((h) => h.res), bh = rate(bld), e2h = rate((h) => h.e2);
  const auc = mean((h) => h.model), resAuc = mean((h) => h.res), bAuc = mean(bld), e2Auc = mean((h) => h.e2);
  const bestBase = Math.max(res, bh);
  const ciRes = bootstrap(hits, (h) => h.model, (h) => h.res, `${key}|residents`), ciBld = bootstrap(hits, (h) => h.model, bld, `${key}|buildings`);
  const byGroup = Object.fromEntries(GROUPS.map((g) => {
    const sel = hits.filter((h) => groupOf(h.muni) === g);
    return [g, { n: sel.length, hit_rate_top20: round(rate((h) => h.model, sel)), baseline_hit_rate_top20: round(rate((h) => h.res, sel)), building_hit_rate_top20: round(rate(bld, sel)), ...(presence ? { e2sfca_hit_rate_top20: round(rate((h) => h.e2, sel)) } : {}) }];
  })) as Record<string, { n: number; hit_rate_top20: number; baseline_hit_rate_top20: number; building_hit_rate_top20: number; e2sfca_hit_rate_top20?: number }>;
  const perMuni = Object.fromEntries(sets.map(({ name }) => {
    const sel = hits.filter((h) => h.muni === name);
    return [name, { n: sel.length, hits: sel.filter((h) => h.model >= 0.8).length, baseHits: sel.filter((h) => h.res >= 0.8).length, buildingHits: sel.filter((h) => bld(h) >= 0.8).length }];
  }));
  const groupsWon = GROUPS.filter((g) => byGroup[g].n > 0 && byGroup[g].hit_rate_top20 >= Math.max(byGroup[g].baseline_hit_rate_top20, byGroup[g].building_hit_rate_top20)).length;
  const beatsRes = ciRes[0] > 0, beatsBld = ciBld[0] > 0;
  const clearly = presence && beatsRes && beatsBld && hit >= bestBase + 0.05 && auc > Math.max(resAuc, bAuc) && groupsWon >= 2;
  const status = presence ? (clearly ? "procjena" : "demo") : beatsRes && t.model === "e2sfca" ? "procjena" : "demo";
  types[key] = {
    label: t.label, model: t.model, validation: presence ? "leave-one-opstina-out" : "leave-one-out",
    places: hits.length,
    excluded_cells: muniData.reduce((a, d) => a + d.excludedPlaces, 0),
    hit_rate_top20: round(hit), baseline_hit_rate_top20: round(res), building_hit_rate_top20: round(bh), building_radius_m: bldKey === "b800" ? 800 : 1600,
    chance: 0.2,
    mean_percentile_auc: round(auc), baseline_mean_percentile_auc: round(resAuc), building_mean_percentile_auc: round(bAuc),
    ...(presence ? { e2sfca_hit_rate_top20: round(e2h), e2sfca_mean_percentile_auc: round(e2Auc), ablation_hit_rate_top20: ablation } : {}),
    ci95_vs_residents: ciRes.map((v) => round(v)), ci95_vs_buildings: ciBld.map((v) => round(v)),
    beats_baseline: beatsRes, beats_building_baseline: beatsBld, groups_won: groupsWon,
    status,
    by_group: byGroup,
    per_opstina: perMuni,
  };
  const name = t.model === "e2sfca" ? "E2SFCA" : t.model === "density" ? "gustina" : "sličnost (logistička)";
  const ci = (c: [number, number]) => `${(100 * c[0]).toFixed(1)} to ${(100 * c[1]).toFixed(1)}`;
  ciRows.push(`| ${t.label} | ${ci(ciRes)} | ${ci(ciBld)} | ${presence ? `${pct(ablation.no_other_places)} / ${pct(ablation.no_other_places_no_buildings)}` : "-"} |`);
  rows.push(`| ${t.label} | ${name} | ${hits.length} | ${pct(hit)} | ${pct(res)} | ${pct(bh)} (${bldKey === "b800" ? "800 m" : "1,6 km"}) | ${presence ? pct(e2h) : "-"} | ${auc.toFixed(2)} / ${resAuc.toFixed(2)} / ${bAuc.toFixed(2)}${presence ? ` / ${e2Auc.toFixed(2)}` : ""} | ${status} |`);
  const g = (k: string) => `${(100 * byGroup[k].hit_rate_top20).toFixed(0)} / ${(100 * byGroup[k].baseline_hit_rate_top20).toFixed(0)} / ${(100 * byGroup[k].building_hit_rate_top20).toFixed(0)}${presence ? ` / ${(100 * (byGroup[k].e2sfca_hit_rate_top20 ?? 0)).toFixed(0)}` : ""} % (${byGroup[k].n})`;
  groupRows.push(`| ${t.label} | ${g("podgorica")} | ${g("primorje")} | ${g("ostalo")} |`);
  if (presence) {
    muniRows.push(`| ${t.label} | ${Object.entries(perMuni).filter(([, v]) => v.n >= 10).map(([k, v]) => `${k} ${v.hits}/${v.baseHits}/${v.buildingHits} of ${v.n}`).join("; ")} |`);
    coefRows.push(`| ${t.label} | ${PRESENCE_FEATURES.map((f, i) => `${f} ${fits[key].coef[i].toFixed(2)}`).join(", ")} |`);
  }
  console.log(`${key.padEnd(10)} places ${String(hits.length).padStart(4)}  model ${hit.toFixed(3)}  residents ${res.toFixed(3)}  buildings ${bh.toFixed(3)}${presence ? `  e2sfca ${e2h.toFixed(3)}  ablation ${JSON.stringify(ablation)}` : ""}  ci_res ${ciRes.map((v) => v.toFixed(3))}  ci_bld ${ciBld.map((v) => v.toFixed(3))}  auc ${auc.toFixed(3)}  groups ${groupsWon}  ${status}`);
}

const built = new Date().toISOString().slice(0, 10);
const method = "res-9 cells of all 25 opštine; hit = the cell of a real place (OpenStreetMap plus Montefarm) is in the top 20 % of the eligible cells of its opština (chance 20 %); baselines = the same cells ranked by residents within 1.6 km (modelled) and by mapped OSM buildings (better of 800 m and 1.6 km), and for presence types also by E2SFCA with the same competitors (residents minus competitors, leave-one-out); škola on res 8; mean percentile = AUC against a random eligible cell; E2SFCA and density types by leave-one-out, presence types (kafić, restoran, market) by leave-one-block-out (Podgorica, Tuzi and Zeta one block); mid-rank percentiles; 95 % intervals by cluster bootstrap over blocks (2000 draws); the completeness gate is off here";
writeFileSync(new URL("validation.json", dir), JSON.stringify({ built, method, blocks: [...new Set(sets.map((x) => BLOCK(x.name)))].map((b) => sets.filter((x) => BLOCK(x.name) === b).map((x) => x.name)), types }, null, 1));
writeFileSync(new URL("presence.json", dir), JSON.stringify({ built, features: PRESENCE_FEATURES, types: fits }, (_, v) => (typeof v === "number" ? round(v, 5) : v)));

const report = `# Poslovna lokacija: validation against two baselines (${built})

Built by \`data-prep/scripts/20_validate_location.ts\` from the shipped files; numbers also in \`web/public/data/location/validation.json\`,
fitted presence coefficients in \`presence.json\`.

Method: ${method}.

| Type | Model | Real places | Hit rate, model | Residents 1.6 km | OSM buildings | E2SFCA | Mean percentile model / residents / buildings (/ E2SFCA) | Shown as |
|---|---|---|---|---|---|---|---|---|
${rows.join("\n")}

95 % cluster-bootstrap interval of the hit-rate difference, in points (procjena needs the lower bound above 0), and the presence
ablations (hit rate without other places nearby / without other places and without building counts):

| Type | Model - residents | Model - buildings | Ablations |
|---|---|---|---|
${ciRows.join("\n")}

By town type, model / residents / buildings (/ E2SFCA) hit rate (places):

| Type | Podgorica | Primorje | Ostalo |
|---|---|---|---|
${groupRows.join("\n")}

Presence model per opština (opštine with at least 10 places), hits model / residents / buildings of n:

| Type | Opštine |
|---|---|
${muniRows.join("\n")}

Fitted coefficients (standardised features, all 25 opštine):

| Type | Coefficients |
|---|---|
${coefRows.join("\n")}

Reading: the presence model (kafić, restoran, market) says how much a cell looks like the cells where such places already
stand, from mapped buildings, street centrality (reach within 800 m and local betweenness within 1.2 km, Porta et al. 2009 and
2012), distance to the town centre, a main street in front, tourist beds, bus stops, offices, schools, sights, other food places
and shops, parking, marketplaces and slope. Same-type places are not a feature, so an empty cell next to a road is not rewarded and
a cluster of cafés is not punished. It is shown as procjena only when it beats residents and buildings clearly, with bootstrap intervals above 0 (rule in the
script header). E2SFCA is listed as context only: it looks for places with few competitors, so it misses existing places by design.
At res 8 (whole country, no opština chosen) the presence model is not validated and the page labels it demo.
E2SFCA (apoteka, pošta, škola) is built to point at cells with few places per resident, so it is expected to find fewer existing
places than the baselines; its rule is unchanged (procjena when it beats the residents baseline).

Limits: OSM is incomplete (places and buildings: only part of Montenegro has mapped buildings); population per cell is an
estimate; distances are straight lines except the street measures; existing places are survivors, so "similar to where places
stand" is not profit; seasonality on the coast is an opština-level effect and cannot change the order inside one opština.
`;
mkdirSync(new URL("docs/reports/", root), { recursive: true });
writeFileSync(new URL("docs/reports/poslovna-validation-2026-11.md", root), report);
console.log("wrote validation.json, presence.json and docs/reports/poslovna-validation-2026-11.md");
