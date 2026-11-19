import { describe, expect, it } from "vitest";
import { fetchNdviHistory, ndviFromDn, parseScenes, pickScenes, readPoint, splitYears } from "./ndvi";

describe("ndviFromDn", () => {
  it("removes the 1000 offset of baseline 04.00 and newer", () => {
    expect(ndviFromDn(1500, 4500, 5.11)).toBeCloseTo((3500 - 500) / 4000);
    expect(ndviFromDn(500, 3500, 3)).toBeCloseTo(0.75);
  });
  it("gives null for nodata and empty pixels", () => {
    expect(ndviFromDn(0, 4000, 5)).toBeNull();
    expect(ndviFromDn(900, 1000, 5)).toBeNull();
  });
});

describe("scenes", () => {
  it("parses the slim STAC answer and skips broken rows", () => {
    const s = parseScenes({ features: [
      { id: "A", properties: { datetime: "2026-06-03T09:30:29Z", "eo:cloud_cover": 12.5, "s2:processing_baseline": "05.11" } },
      { id: "B", properties: { datetime: "bad" } },
    ] });
    expect(s).toEqual([{ id: "A", date: "2026-06-03", cloud: 12.5, baseline: 5.11 }]);
  });
  it("keeps the least cloudy scene of each half month, in date order", () => {
    const s = (id: string, date: string, cloud: number) => ({ id, date, cloud, baseline: 5 });
    expect(pickScenes([s("c", "2026-06-20", 5), s("a", "2026-06-02", 30), s("b", "2026-06-12", 10), s("d", "2026-06-28", 1)]).map((x) => x.id)).toEqual(["b", "d"]);
  });
  it("reads a point only when SCL says clear", () => {
    expect(readPoint({ values: [1500, 4500, 4] }, 5)).toBeCloseTo(0.75);
    expect(readPoint({ values: [8974, 9286, 8] }, 5)).toBeNull(); // cloud
    expect(readPoint({ values: [1500, 4500, 3] }, 5)).toBeNull(); // shadow
    expect(readPoint({ values: [1500, null, 4] }, 5)).toBeNull();
    expect(readPoint(null, 5)).toBeNull();
  });
});

describe("splitYears", () => {
  it("splits at 365 days and averages each year", () => {
    const r = splitYears([{ date: "2025-06-01", ndvi: 0.4 }, { date: "2026-06-01", ndvi: 0.6 }, { date: "2026-07-01", ndvi: 0.8 }], new Date("2026-11-18T12:00:00Z"));
    expect(r.before).toHaveLength(1);
    expect(r.recent).toHaveLength(2);
    expect(r.beforeMean).toBeCloseTo(0.4);
    expect(r.recentMean).toBeCloseTo(0.7);
    expect(splitYears([], new Date()).recentMean).toBeNull();
  });
});

describe("fetchNdviHistory (mock fetch)", () => {
  const json = (body: unknown, ok = true) => Promise.resolve({ ok, json: () => Promise.resolve(body) } as Response);
  it("searches once, reads one point per half month and drops cloudy pixels", async () => {
    const calls: string[] = [];
    const doFetch = ((url: string) => {
      calls.push(url);
      if (url.includes("/stac/")) {
        return json({ features: [
          { id: "S1", properties: { datetime: "2026-06-03T09:30:00Z", "eo:cloud_cover": 5, "s2:processing_baseline": "05.11" } },
          { id: "S2", properties: { datetime: "2026-06-05T09:30:00Z", "eo:cloud_cover": 40, "s2:processing_baseline": "05.11" } },
          { id: "S3", properties: { datetime: "2026-07-03T09:30:00Z", "eo:cloud_cover": 1, "s2:processing_baseline": "05.11" } },
        ] });
      }
      return json(url.includes("item=S1") ? { values: [1500, 4500, 4] } : { values: [9000, 9000, 9] });
    }) as typeof fetch;
    const h = await fetchNdviHistory(19.26, 42.44, new Date("2026-11-18T00:00:00Z"), doFetch);
    expect(h).toEqual({ points: [{ date: "2026-06-03", ndvi: 0.75 }], checked: 2, failed: 0 });
    expect(calls.filter((u) => u.includes("/item/point/"))).toHaveLength(2);
    expect(calls.some((u) => u.includes("item=S2"))).toBe(false);
  });
  it("gives null when the service is down", async () => {
    const down = (() => Promise.reject(new Error("offline"))) as typeof fetch;
    expect(await fetchNdviHistory(19.26, 42.44, new Date(), down)).toBeNull();
  });
  const scenes = (n: number) => json({ features: Array.from({ length: n }, (_, k) => (
    { id: `S${k}`, properties: { datetime: `2026-${String(1 + Math.floor(k / 2)).padStart(2, "0")}-${k % 2 ? "20" : "05"}T09:30:00Z`, "eo:cloud_cover": 5, "s2:processing_baseline": "05.11" } })) });
  it("counts point reads the service did not answer", async () => {
    const doFetch = ((url: string) => url.includes("/stac/") ? scenes(4)
      : url.includes("item=S0") ? json({ values: [1500, 4500, 4] }) : json({}, false)) as typeof fetch;
    const h = await fetchNdviHistory(19.26, 42.44, new Date("2026-11-18T00:00:00Z"), doFetch);
    expect(h).toMatchObject({ checked: 4, failed: 3 });
    expect(h!.points).toHaveLength(1);
  });
  it("stops reading and gives null when the card is closed (aborted)", async () => {
    const ctl = new AbortController();
    let reads = 0;
    const doFetch = ((url: string, init?: RequestInit) => {
      if (url.includes("/stac/")) return scenes(20);
      reads++;
      if (reads === 2) ctl.abort();
      return init?.signal?.aborted ? Promise.reject(new Error("aborted")) : json({ values: [1500, 4500, 4] });
    }) as typeof fetch;
    expect(await fetchNdviHistory(19.26, 42.44, new Date("2026-11-18T00:00:00Z"), doFetch, ctl.signal)).toBeNull();
    expect(reads).toBeLessThan(8); // 4 workers, each stops after its current read
  });
});
