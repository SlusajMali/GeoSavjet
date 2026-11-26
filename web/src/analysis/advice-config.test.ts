import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const load = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const advice = load("../../../data-prep/config/advice.json");
const crops = load("../../../data-prep/config/crops.json");
const cropIds = new Set(Object.keys(crops.crops ?? {}));

describe("advice.json", () => {
  it("every item has a known source and valid months", () => {
    for (const i of advice.items) {
      expect(advice.sources[i.source_id], i.source_id).toBeDefined();
      for (const m of [i.monthFrom, i.monthTo]) {
        expect(m).toBeGreaterThanOrEqual(1);
        expect(m).toBeLessThanOrEqual(12);
      }
    }
  });
  it("no unread sources", () => {
    for (const s of Object.values<{ read: string }>(advice.sources)) expect(s.read).not.toBe("not read");
  });
  it("planting items only for crops in crops.json", () => {
    expect(cropIds.size).toBeGreaterThan(0);
    for (const i of advice.items.filter((x: { kind: string }) => x.kind === "planting"))
      expect(cropIds.has(i.cropId), i.cropId).toBe(true);
  });
  it("no em dash and no doses", () => {
    const s = JSON.stringify(advice);
    expect(s).not.toContain("\u2014");
    expect(s).not.toMatch(/\d\s?(ml|kg|g\/l)/i);
  });
});
