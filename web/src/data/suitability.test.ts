import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { scoreAt } from "../analysis/grid";
import { gunzip } from "./decode";
import { loadIndex, loadMunicipality, type Source } from "./suitability";

const root = fileURLToPath(new URL("../../public/data/suitability/", import.meta.url));
const disk: Source = {
  json: async (path) => JSON.parse(await readFile(root + path, "utf-8")),
  bytes: async (path) => {
    const b = await readFile(root + path);
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  },
};

describe("gunzip", () => {
  it("unpacks what CompressionStream packed", async () => {
    const original = Uint8Array.from([0, 1, 2, 3, 254, 255, 255, 7]);
    const packed = await new Response(new Blob([original]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer();
    expect(Array.from(await gunzip(packed))).toEqual(Array.from(original));
  });

  it("returns bytes unchanged when the server or browser already unpacked them", async () => {
    const plain = Uint8Array.from([80, 80, 0, 255, 31, 12]);
    expect(Array.from(await gunzip(plain.buffer))).toEqual(Array.from(plain));
  });
});

describe("real build output", { timeout: 60_000 }, () => { // reads real files from disk: slow under full-suite load
  it("lists 14 crops (kajsija and lijeska included, nothing uskoro) and 25 municipalities, Tuzi and Zeta included", async () => {
    const index = await loadIndex(disk);
    expect(index.crops).toHaveLength(14);
    expect(index.crops.map((c) => c.id)).toEqual(expect.arrayContaining(["kajsija", "lijeska"]));
    expect(index.coming_soon ?? []).toEqual([]);
    expect(index.municipalities).toHaveLength(25);
    expect(index.municipalities.map((m) => m.slug)).toEqual(expect.arrayContaining(["tuzi", "zeta"]));
    expect(index.status).toContain("privremene");
  });

  it("gives every crop a file for Tuzi and Zeta, and a nearest opština whenever there is no zone", async () => {
    const index = await loadIndex(disk);
    let empty = 0;
    for (const crop of index.crops) {
      for (const m of index.municipalities) {
        const r = (await disk.json(`${crop.id}/${m.slug}.json`)) as {
          summary: { zone_count: number };
          nearest_with_zones: string | null;
          nearest_zone_km?: number | null;
        };
        if (r.summary.zone_count === 0) {
          empty++;
          expect(r.nearest_with_zones, `${crop.id}/${m.slug}`).not.toBeNull();
          expect(index.municipalities.map((x) => x.slug)).toContain(r.nearest_with_zones);
          // border of this opština to the edge of the nearest zone of at least 1 ha, straight line; 0 = that zone touches the
          // border (mandarina/cetinje: Podgorica); Montenegro is under 200 km across
          expect(r.nearest_zone_km, `${crop.id}/${m.slug}`).toBeGreaterThanOrEqual(0);
          expect(r.nearest_zone_km, `${crop.id}/${m.slug}`).toBeLessThan(200);
        }
      }
    }
    expect(empty).toBeGreaterThan(0); // the honest "no result + nearest opština" path is really used
  }, 60_000); // reads every crop x opština file from disk; over 5 s under full-suite load

  it("carries the tree and OSM plantation shares on the zones (labels, not scores)", async () => {
    const bar = await loadMunicipality(disk, "maslina", "bar");
    for (const z of bar.zones) {
      expect(z.tree_share).toBeGreaterThanOrEqual(0);
      expect(z.tree_share).toBeLessThanOrEqual(1);
      expect(z.osm_plantation_share).toBeGreaterThanOrEqual(0);
    }
    expect(bar.zones.some((z) => (z.osm_plantation_share ?? 0) > 0)).toBe(true);
  });

  it("loads olive for Bar with a score grid that matches its size", async () => {
    const bar = await loadMunicipality(disk, "maslina", "bar");
    expect(bar.scores.length).toBe(bar.width * bar.height);
    expect(bar.zones.length).toBeGreaterThan(0);
  });

  it("finds the best Bar olive zone's centroid on a scored cell of at least S2 (projection lines up with Python)", async () => {
    const bar = await loadMunicipality(disk, "maslina", "bar");
    const best = bar.zones[0];
    const v = scoreAt(bar, bar.scores, best.centroid_lonlat[0], best.centroid_lonlat[1]);
    expect(v).not.toBeNull();
    expect(v as number).toBeGreaterThanOrEqual(50);
  });

});
