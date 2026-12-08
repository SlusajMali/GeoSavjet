import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { loadClassGrids, loadMunicipality, type Source, type Zone } from "../data/suitability";
import { labelClassZones } from "./classes";
import { labelCells, NODATA, type GridInfo } from "./grid";
import area from "@turf/area";
import { matchListedZone, preferListedClass, zonePolygon, zoneStats } from "./zones";

const root = fileURLToPath(new URL("../../public/data/suitability/", import.meta.url));
const disk: Source = {
  json: async (p) => JSON.parse(await readFile(root + p, "utf-8")),
  bytes: async (p) => {
    const b = await readFile(root + p);
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  },
};

describe("zoneStats", () => {
  const grid: GridInfo = { x0: 400000, y1: 4700000, cell_m: 20, width: 4, height: 2 };
  const scores = Uint8Array.from([80, 60, 0, 0, 0, 0, 0, 90]);

  it("counts cells, area and mean score per zone", () => {
    const { labels, count } = labelCells(grid, (i) => scores[i] !== NODATA && scores[i] >= 60);
    const stats = zoneStats(grid, scores, labels, count);
    expect(stats).toHaveLength(2);
    expect(stats[0]).toMatchObject({ label: 1, cells: 2, area_m2: 800, meanScore: 70 });
    expect(stats[1]).toMatchObject({ label: 2, cells: 1, area_m2: 400, meanScore: 90 });
  });
});

describe("matchListedZone", () => {
  const zone = (id: number, cells: number, centroid: [number, number]): Zone => ({
    id, cells, area_m2: cells * 400, mean_score: 70, max_score: 80, centroid_lonlat: centroid,
    bbox_lonlat: [0, 0, 0, 0], confidence: "visoka",
  });
  const stat = { label: 1, cells: 100, area_m2: 40000, meanScore: 70, centroid: [19.2, 42.0] as [number, number] };

  it("matches a zone at the same place with almost the same size", () => {
    const hit = matchListedZone(stat, [zone(5, 99, [19.2001, 42.0001])]);
    expect(hit?.id).toBe(5);
  });

  it("does not match a zone that is far away or a very different size", () => {
    expect(matchListedZone(stat, [zone(1, 100, [19.3, 42.0])])).toBeNull();
    expect(matchListedZone(stat, [zone(2, 400, [19.2, 42.0])])).toBeNull();
  });

  it("takes the class of the matching listed zone (the build decides on the unrounded index), else keeps the browser class", () => {
    const near = { ...stat, cls: "S1" as const };
    const far = { ...stat, label: 2, centroid: [19.5, 42.5] as [number, number], cls: "S1" as const };
    const stats = [near, far];
    preferListedClass(stats, [{ ...zone(5, 100, [19.2, 42.0]), class: "S2" }]);
    expect(stats.map((s) => s.cls)).toEqual(["S2", "S1"]);
  });
});

describe("real Bar olive data", () => {
  it("finds a browser zone for nearly every one of the top 20 zones listed by Python", async () => {
    const bar = await loadMunicipality(disk, "maslina", "bar");
    const { classes } = await loadClassGrids(disk, "maslina", "bar", bar.width * bar.height);
    const { labels, count } = labelClassZones(bar, classes, bar.zone_block_cells ?? 0);
    const stats = zoneStats(bar, bar.scores, labels, count, classes);
    const unmatched = bar.zones.slice(0, 20).filter(
      (z) => !stats.some((s) => matchListedZone(s, [z]) !== null),
    );
    expect(unmatched.length).toBeLessThanOrEqual(2);
  });
});

describe("zonePolygon", () => {
  it("covers only the cells of the label, not the bounding box", () => {
    const g = { x0: 500000, y1: 4700000, cell_m: 20, width: 4, height: 4 };
    // L shape of 7 cells in a 4x4 box
    const labels = Int32Array.from([1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0]);
    const poly = zonePolygon(g, labels, 1);
    const m2 = area({ type: "Feature", properties: {}, geometry: poly });
    expect(m2 / 400).toBeCloseTo(6, 1); // 6 cells of 20 m x 20 m
    expect(zonePolygon(g, labels, 2).coordinates).toEqual([]);
  });
});
