import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { loadMunicipality, type Source } from "../data/suitability";
import { topPlaceTexts, whereFrom } from "../explain/topzones";
import { labelZones, lonLatToCell, type GridInfo } from "./grid";
import { pickTopZones, rankKey, TOP_RULES } from "./topzones";
import { matchListedZone, zoneStats } from "./zones";

// 100 m cells, 40 x 20 grid; zones are drawn as rectangles of scores
const g: GridInfo = { x0: 400000, y1: 4700000, cell_m: 100, width: 40, height: 20 };
function grid(rects: [r0: number, c0: number, r1: number, c1: number, score: number][]) {
  const scores = new Uint8Array(g.width * g.height);
  for (const [r0, c0, r1, c1, s] of rects) for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) scores[r * g.width + c] = s;
  const { labels, count } = labelZones(g, scores, 60);
  return { labels, stats: zoneStats(g, scores, labels, count) };
}
const rules = { ...TOP_RULES, count: 3, minAreaM2: 80_000, fallbackMinAreaM2: 10_000, minSeparationM: 500 };

describe("pickTopZones", () => {
  it("ranks by mean score with a small size bonus, and skips zones under the size floor", () => {
    const { labels, stats } = grid([
      [0, 0, 3, 3, 70], // 16 ha, 70
      [0, 10, 2, 12, 90], // 9 ha, 90
      [0, 20, 3, 23, 90], // 16 ha, 90 (same score, bigger)
      [10, 0, 10, 0, 99], // 1 ha, 99: under the 8 ha floor
    ]);
    const top = pickTopZones(g, labels, stats, rules);
    expect(top.map((t) => [t.rank, t.stat.meanScore, t.stat.area_m2])).toEqual([[1, 90, 160_000], [2, 90, 90_000], [3, 70, 160_000]]);
  });

  it("lets a much bigger area outrank a slightly higher tiny one", () => {
    const s = (meanScore: number, ha: number) => ({ label: 1, cells: ha, area_m2: ha * 10_000, meanScore, centroid: [0, 0] as [number, number] });
    expect(rankKey(s(89.1, 1200))).toBeGreaterThan(rankKey(s(90.8, 5)));
    expect(rankKey(s(90, 1))).toBe(90);
    expect(rankKey(s(80, 10))).toBe(82);
  });

  it("falls back to the 1 ha floor when too few big zones exist", () => {
    const { labels, stats } = grid([[0, 0, 3, 3, 70], [10, 30, 10, 30, 99]]);
    const top = pickTopZones(g, labels, stats, rules);
    expect(top.map((t) => t.stat.meanScore)).toEqual([99, 70]);
  });

  it("keeps listed places apart", () => {
    const { labels, stats } = grid([
      [0, 0, 3, 3, 90],
      [0, 5, 3, 8, 85], // 5 cells (500 m) between centres: too close at 600 m separation
      [15, 30, 18, 33, 80],
    ]);
    const top = pickTopZones(g, labels, stats, { ...rules, minSeparationM: 600 });
    expect(top.map((t) => t.stat.meanScore)).toEqual([90, 80]);
  });

  it("puts the marker on a real cell of a curved zone and returns its bounding box", () => {
    // an L shape: its centre of mass lies outside the zone
    const { labels, stats } = grid([[0, 0, 9, 1, 80], [8, 0, 9, 9, 80]]);
    const [top] = pickTopZones(g, labels, stats, rules);
    const cell = lonLatToCell(g, top.anchor[0], top.anchor[1])!;
    expect(labels[cell.row * g.width + cell.col]).toBe(top.stat.label);
    const [w, s, e, n] = top.bbox;
    expect(w).toBeLessThan(e);
    expect(s).toBeLessThan(n);
    expect(lonLatToCell(g, w + 1e-6, n - 1e-6)).toEqual({ row: 0, col: 0 });
    expect(lonLatToCell(g, e - 1e-6, s + 1e-6)).toEqual({ row: 9, col: 9 });
  });

  it("returns nothing when there are no zones", () => {
    const { labels, stats } = grid([]);
    expect(pickTopZones(g, labels, stats, rules)).toEqual([]);
  });
});

describe("topPlaceTexts", () => {
  const f = (o: Record<string, number | null>) => o;
  it("names the two strongest factors and the weakest one", () => {
    const [t] = topPlaceTexts([{ areaM2: 120_000, meanScore: 83.6, confidence: "visoka", factors: f({ slope: 0.95, aspect: 0.9, elevation: 0.85, precip: 0.6, ndvi: null }) }]);
    expect(t.meta).toBe("12 ha · vrlo pogodno · pouzdanost visoka");
    expect(t.why).toBe("Ističu se nagib terena i izloženost suncu, slabija strana je godišnje padavine (uslovno).");
  });

  it("says what sets each place apart within the list, and says Svi faktori only once", () => {
    const good = { elevation: 0.9, cold: 0.9, aspect: 0.85 };
    const texts = topPlaceTexts([
      { areaM2: 1_200_000, meanScore: 89.1, confidence: "visoka", factors: f(good), anchor: [19.87, 42.84] },
      { areaM2: 400_000, meanScore: 90.4, confidence: "visoka", factors: f(good), anchor: [19.87, 42.8] },
      { areaM2: 300_000, meanScore: 89, confidence: "visoka", factors: f({ ...good, aspect: 0.97 }), anchor: [19.9, 42.84] },
      { areaM2: 300_000, meanScore: 89, confidence: "visoka", factors: f(good), anchor: [19.84, 42.84] },
    ]);
    expect(texts[0].why).toBe("Najveće područje na listi. Svi faktori su u rasponu „dobro“, najjači su nadmorska visina i zimske temperature.");
    expect(texts[1].why).toBe("Leži 4,4 km južno od mjesta 1 (vazdušna udaljenost). Najviša prosječna ocjena na listi.");
    expect(texts[2].why).toMatch(/^Leži 2,\d km istočno od mjesta 1 \(vazdušna udaljenost\)\. Najbolja izloženost suncu od svih mjesta na listi \(97%\)\.$/);
    expect(texts[3].why).toMatch(/^Leži 2,\d km zapadno od mjesta 1 \(vazdušna udaljenost\)\.$/);
    expect(texts.filter((t) => t.why.includes("Svi faktori"))).toHaveLength(1);
  });

  it("gives place 1 a lead even when it is neither the biggest nor the highest", () => {
    const x = { confidence: "visoka" as const, factors: f({ slope: 0.9 }) };
    const [first] = topPlaceTexts([{ ...x, areaM2: 100_000, meanScore: 85 }, { ...x, areaM2: 200_000, meanScore: 86 }, { ...x, areaM2: 50_000, meanScore: 84 }]);
    expect(first.why.startsWith("Najbolji spoj ocjene i veličine na listi.")).toBe(true);
  });

  it("tells otherwise equal places apart by where they lie from place 1", () => {
    const same = { areaM2: 300_000, meanScore: 89, confidence: "visoka" as const, factors: f({ elevation: 0.9 }) };
    const [, second] = topPlaceTexts([{ ...same, areaM2: 900_000, anchor: [19.87, 42.84] }, { ...same, anchor: [19.87, 42.8] }, { ...same, anchor: [19.9, 42.84] }]);
    expect(second.why).toBe("Leži 4,4 km južno od mjesta 1 (vazdušna udaljenost).");
    expect(whereFrom([19.87, 42.84], [19.9, 42.87])).toBe("4,1 km sjeveroistočno od mjesta 1");
  });

  it("handles a place without a breakdown", () => {
    const [t] = topPlaceTexts([{ areaM2: 50_000, meanScore: 90, confidence: null, factors: null }]);
    expect(t.meta).toBe("5 ha · vrlo pogodno");
    expect(t.why).toContain("prvih 1500");
  });
});

describe("model v2 places (class, limiting, rating means)", () => {
  const criteria = [{ code: 11, id: "slope", label_bs: "nagib terena" }, { code: 12, id: "elevation", label_bs: "nadmorska visina" }];
  it("lists S1 places before S2 places, then by score and size", () => {
    const st = (label: number, meanScore: number, cls: "S1" | "S2", c: number) => ({ label, cells: 9, area_m2: 90_000, meanScore, centroid: [0, 0] as [number, number], cls, c });
    const labels = new Int32Array(g.width * g.height);
    const stats = [st(1, 74, "S2", 0), st(2, 80, "S1", 10), st(3, 90, "S1", 20)];
    for (const s0 of stats) for (let r = 0; r < 3; r++) for (let c = s0.c; c < s0.c + 3; c++) labels[r * g.width + c] = s0.label;
    expect(pickTopZones(g, labels, stats, rules).map((t) => t.stat.label)).toEqual([3, 2, 1]);
    stats[0].meanScore = 95; // an S2 zone never outranks an S1 zone, however high its mean (zones.py zone_order)
    expect(pickTopZones(g, labels, stats, rules).map((t) => t.stat.label)).toEqual([3, 2, 1]);
  });

  it("meta line takes the class band; why names the limiting factor from index.json", () => {
    const base = { confidence: "visoka" as const, factors: null };
    const t = topPlaceTexts([
      { ...base, areaM2: 200_000, meanScore: 92, cls: "S1", limiting: null, ratings: { slope: 100, elevation: 95 }, anchor: [19.87, 42.84] },
      { ...base, areaM2: 100_000, meanScore: 72, cls: "S2", limiting: "slope", ratings: { slope: 70, elevation: 100 }, anchor: [19.87, 42.8] },
    ], criteria);
    expect(t[0].meta).toBe("20 ha · vrlo pogodno · pouzdanost visoka");
    expect(t[1].meta).toBe("10 ha · pogodno uz ograničenja · pouzdanost visoka");
    expect(t[0].why).toBe("Najveće područje i najviša ocjena na listi.");
    expect(t[1].why).toBe("Leži 4,4 km južno od mjesta 1 (vazdušna udaljenost). Najbolje na listi: nadmorska visina (100%). Najviše ograničava: nagib terena.");
    for (const x of t) expect(JSON.stringify(x)).not.toMatch(/undefined|null|NaN|—/);
  });
});

describe("real data", { timeout: 60_000 }, () => { // reads real grids from disk: slow under full-suite load
  const root = fileURLToPath(new URL("../../public/data/suitability/", import.meta.url));
  const disk: Source = {
    json: async (p) => JSON.parse(await readFile(root + p, "utf-8")),
    bytes: async (p) => {
      const b = await readFile(root + p);
      return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
    },
  };

  it.each([["jabuka", "berane"], ["maslina", "bar"], ["vinova_loza", "podgorica"]])("%s in %s: ranked, spaced places that mostly have a factor breakdown", async (crop, slug) => {
    const m = await loadMunicipality(disk, crop, slug);
    const { labels, count } = labelZones(m, m.scores, 60, m.zone_block_cells ?? 0);
    const stats = zoneStats(m, m.scores, labels, count);
    const top = pickTopZones(m, labels, stats);
    console.log(crop, slug, top.map((t) => `${t.rank}: ${t.stat.meanScore} / ${Math.round(t.stat.area_m2 / 1e4)} ha / ${matchListedZone(t.stat, m.zones) ? "listed" : "-"}`).join("; "));
    expect(top.length).toBeGreaterThan(0);
    for (let k = 1; k < top.length; k++) expect(rankKey(top[k].stat)).toBeLessThanOrEqual(rankKey(top[k - 1].stat));
    expect(top.filter((t) => matchListedZone(t.stat, m.zones)).length).toBeGreaterThanOrEqual(Math.ceil(top.length / 2));
    // every place reads differently: the list exists to tell them apart (Berane jabuka: all factors at "dobro" everywhere)
    const texts = topPlaceTexts(top.map((t) => {
      const z = matchListedZone(t.stat, m.zones);
      return { areaM2: t.stat.area_m2, meanScore: t.stat.meanScore, factors: z?.factor_means ?? null, confidence: z?.confidence ?? null, anchor: t.anchor };
    }));
    console.log(texts.map((t) => `TXT ${t.why}`).join("\n"));
    for (let a = 0; a < texts.length; a++) for (let b = a + 1; b < texts.length; b++) expect(texts[a].why).not.toBe(texts[b].why);
    expect(texts.filter((t) => t.why.includes("Svi faktori")).length).toBeLessThanOrEqual(1);
    for (const t of texts.slice(1)) expect(t.why).toMatch(/^Leži \d+(,\d)? km \S+ od mjesta 1 \(vazdušna udaljenost\)\./);
  });
});
