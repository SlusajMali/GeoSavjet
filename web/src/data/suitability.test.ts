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

describe("real build output", () => {
  it("lists 7 crops and 23 municipalities", async () => {
    const index = await loadIndex(disk);
    expect(index.crops).toHaveLength(7);
    expect(index.municipalities).toHaveLength(23);
    expect(index.status).toContain("privremene");
  });

  it("loads olive for Bar with a score grid that matches its size", async () => {
    const bar = await loadMunicipality(disk, "maslina", "bar");
    expect(bar.scores.length).toBe(bar.width * bar.height);
    expect(bar.zones.length).toBeGreaterThan(0);
  });

  it("finds the best Bar olive zone's centroid on a good cell (projection lines up with Python)", async () => {
    const bar = await loadMunicipality(disk, "maslina", "bar");
    const best = bar.zones[0];
    const v = scoreAt(bar, bar.scores, best.centroid_lonlat[0], best.centroid_lonlat[1]);
    expect(v).not.toBeNull();
    expect(v as number).toBeGreaterThanOrEqual(60);
  });
});
