// Integration test on the real model v2 build (web/public/data/suitability, the served folder; skipped without it).
// Codes against the file FORMAT, not current numbers: a full rebuild runs later.
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { cellFacts, isExcluded, labelClassZones } from "../analysis/classes";
import { cellToLonLat, NODATA } from "../analysis/grid";
import { matchListedZone, zoneStats } from "../analysis/zones";
import { cellText, criterionLabel, limitingLine } from "../explain/classes";
import { isV2Result, loadIndex, loadMaskV2, loadMunicipalityV2, SUITABILITY_DIR, suitabilityBase, type Source } from "./suitability";

const V2 = "suitability";
const root = fileURLToPath(new URL(`../../public/data/${V2}/`, import.meta.url));
const disk: Source = {
  json: async (path) => JSON.parse(await readFile(root + path, "utf-8")),
  bytes: async (path) => {
    const b = await readFile(root + path);
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  },
};

describe("data folder", () => {
  it("is one constant, the served v2 folder by default; VITE_SUITABILITY_DIR points a preview at another build", () => {
    expect(SUITABILITY_DIR).toBe(import.meta.env.VITE_SUITABILITY_DIR || V2);
    expect(suitabilityBase("/")).toBe(`/data/${SUITABILITY_DIR}/`);
    expect(suitabilityBase("/app/", "suitability-v2")).toBe("/app/data/suitability-v2/");
  });
});

describe.skipIf(!existsSync(root + "index.json"))("real v2 build (podgorica)", { timeout: 60_000 }, () => {
  it("index.json lists the criteria with Bosnian labels and no basis field", async () => {
    const index = await loadIndex(disk);
    expect(index.criteria?.length).toBeGreaterThanOrEqual(17);
    expect(criterionLabel(index.criteria, 17)).toBe("šuma, potrebno krčenje");
    expect(index.crops.some((c) => "basis" in c)).toBe(false);
  });

  it("loads classes, limiting codes and zones that match the build, with limiting labels from index.json", async () => {
    const index = await loadIndex(disk);
    const m = await loadMunicipalityV2(disk, "vinova_loza", "podgorica");
    const n = m.width * m.height;
    expect(isV2Result(m)).toBe(true);
    expect([m.scores.length, m.classes.length, m.limiting.length]).toEqual([n, n, n]);

    // every class code is known, a cell has a class exactly where it has a score
    const seen = new Set<number>();
    for (let i = 0; i < n; i++) {
      seen.add(m.classes[i]);
      if ((m.scores[i] === NODATA) !== (m.classes[i] === 0 || m.classes[i] === 255)) throw new Error(`cell ${i}: class and score disagree`);
    }
    expect([...seen].every((c) => [0, 1, 2, 3, 4, 255].includes(c))).toBe(true);
    expect(seen.has(1) || seen.has(2)).toBe(true);

    // limiting codes all have a label in index.json
    const codes = new Set(m.limiting);
    codes.delete(0);
    for (const c of codes) expect(criterionLabel(index.criteria, c), `code ${c}`).not.toBeNull();

    // zones from the class file: the build's listed zones are found again
    const { labels, count } = labelClassZones(m, m.classes, m.zone_block_cells ?? 0);
    const stats = zoneStats(m, m.scores, labels, count, m.classes);
    expect(count).toBeGreaterThanOrEqual(m.summary.zone_count ?? 0);
    const listed = m.zones.slice(0, 50);
    const found = listed.filter((z) => stats.some((s) => matchListedZone(s, [z]) === z && s.cls === z.class));
    expect(found.length).toBeGreaterThanOrEqual(Math.ceil(listed.length * 0.9));

    // a zone with a limiting factor reads "Najviše ograničava: <label_bs>"
    const limited = m.zones.find((z) => z.limiting);
    if (limited) expect(limitingLine(index.criteria, limited.limiting!)).toMatch(/^Najviše ograničava: \S.+\.$/);
    expect(m.zones.every((z) => z.class === "S1" || z.class === "S2")).toBe(true);
    expect(m.zones.every((z) => z.rating_means && !("factor_means" in z))).toBe(true);
    expect(isExcluded(m.classes, m.limiting)).toBe(false);
  });

  it("reads the mask reason and label files; a masked cell has no score and its card has no score text", async () => {
    const index = await loadIndex(disk);
    const m = await loadMunicipalityV2(disk, "vinova_loza", "podgorica");
    const mask = await loadMaskV2(disk, "podgorica", m.width * m.height);
    let masked = -1;
    for (let i = 0; i < mask.reason.length; i++) {
      if (mask.reason[i] > 0 && m.scores[i] !== NODATA) throw new Error(`cell ${i} is masked with a score`);
      if (mask.reason[i] === 6 && masked < 0) masked = i;
    }
    expect(masked).toBeGreaterThanOrEqual(0);
    const row = Math.floor(masked / m.width);
    const [lon, lat] = cellToLonLat(m, row, masked - row * m.width);
    const facts = cellFacts(m, { ...m, ...mask }, lon, lat)!;
    expect(facts.reason).toBe(6);
    const t = cellText({ cropLabel: "Vinova loza", ...facts, excluded: false }, index.criteria);
    expect(t.text).toBe("Nacionalni park ili rezervat.");
    expect(t.band).toBeNull();
  });

  it("reads the canyon grid with the masks; a canyon cell has no score and says so; a missing canyon file is no error", async () => {
    const m = await loadMunicipalityV2(disk, "vinova_loza", "podgorica");
    const mask = await loadMaskV2(disk, "podgorica", m.width * m.height);
    const i = mask.canyon!.findIndex((v) => v === 1);
    expect(i).toBeGreaterThanOrEqual(0);
    expect(m.scores[i]).toBe(NODATA);
    const row = Math.floor(i / m.width);
    const [lon, lat] = cellToLonLat(m, row, i - row * m.width);
    expect(cellFacts(m, { ...m, ...mask }, lon, lat)!.canyon).toBe(true);
    const noCanyon: Source = { ...disk, bytes: (p) => (p.endsWith("canyon.bin.gz") ? Promise.reject(new Error("404")) : disk.bytes(p)) };
    expect((await loadMaskV2(noCanyon, "podgorica", m.width * m.height)).canyon).toBeUndefined();
  });

  it("finds every crop excluded in a municipality (crops.json exclude_municipalities) from the data alone", async () => {
    const crops = (await import("../../../data-prep/config/crops.json")).default.crops as Record<string, { exclude_municipalities?: string[] }>;
    const pairs = Object.entries(crops).flatMap(([crop, c]) => (c.exclude_municipalities ?? []).map((slug) => [crop, slug] as const));
    expect(pairs.length).toBeGreaterThan(0);
    for (const [crop, slug] of pairs) {
      if (!existsSync(`${root}${crop}/${slug}.class.bin.gz`)) continue;
      const m = await loadMunicipalityV2(disk, crop, slug);
      expect(isExcluded(m.classes, m.limiting), `${crop}/${slug}`).toBe(true);
      expect(m.zones).toEqual([]);
    }
    const open = await loadMunicipalityV2(disk, "tresnja", "podgorica");
    expect(isExcluded(open.classes, open.limiting)).toBe(false);
  });
});
