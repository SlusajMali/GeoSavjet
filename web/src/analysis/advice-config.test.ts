import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

type Item = {
  cropId: string; kind: string; region: string; monthFrom: number; monthTo: number;
  text: string; source_id: string; confidence: string; url: string; page: number; quote: string;
};
const load = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const advice = load("../../../data-prep/config/advice.json");
const crops = load("../../../data-prep/config/crops.json");
const cropIds = new Set(Object.keys(crops.crops ?? {}));
const items: Item[] = advice.items;

describe("advice.json schema", () => {
  it("has version 1 and the pinned enums", () => {
    expect(advice.version).toBe(1);
    for (const i of items) {
      expect(["planting", "care"]).toContain(i.kind);
      expect(["izvor", "procjena"]).toContain(i.confidence);
      expect(["all", "south", "continental"]).toContain(i.region);
    }
    for (const s of Object.values<{ read: string }>(advice.sources))
      expect(["full", "chapters", "abstract"]).toContain(s.read);
  });
  it("every item has source, valid months, url, page, quote, text", () => {
    for (const i of items) {
      expect(advice.sources[i.source_id], i.source_id).toBeDefined();
      for (const m of [i.monthFrom, i.monthTo]) {
        expect(Number.isInteger(m)).toBe(true);
        expect(m).toBeGreaterThanOrEqual(1);
        expect(m).toBeLessThanOrEqual(12);
      }
      expect(i.monthFrom).toBeLessThanOrEqual(i.monthTo);
      expect(new URL(i.url).protocol).toBe("https:");
      expect(i.url).not.toMatch(/\s|[^:]\/\//);
      expect(Number.isInteger(i.page) && i.page > 0).toBe(true);
      expect(i.quote.length).toBeGreaterThan(20);
      expect(i.text.length).toBeGreaterThan(10);
    }
    for (const s of Object.values<{ url: string }>(advice.sources)) expect(new URL(s.url).protocol).toBe("https:");
  });
  it("cropId exists in crops.json for planting and care", () => {
    expect(cropIds.size).toBeGreaterThan(0);
    for (const i of items) expect(cropIds.has(i.cropId), i.cropId).toBe(true);
  });
  it("planting items of one crop and region do not overlap", () => {
    const p = items.filter((i) => i.kind === "planting");
    for (const a of p)
      for (const b of p)
        if (a !== b && a.cropId === b.cropId && (a.region === b.region || a.region === "all" || b.region === "all"))
          expect(a.monthTo < b.monthFrom || b.monthTo < a.monthFrom, `${a.cropId} ${a.region}/${b.region}`).toBe(true);
  });
  it("no em dash, no doses", () => {
    const s = JSON.stringify(advice);
    expect(s).not.toContain("\u2014");
    for (const i of items) expect(`${i.text} ${i.quote}`).not.toMatch(/\d\s*(ml|kg|%|l\s*\/\s*ha|g\s*\/\s*l)/i);
  });
});
