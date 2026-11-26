import { describe, expect, it } from "vitest";
import { nearestPlaceName, parsePlaceName } from "./placename";

const feat = (name: string, lon: number, lat: number, osm_value: string, osm_key = "place") => ({ geometry: { coordinates: [lon, lat] }, properties: { name, osm_value, osm_key } });
const json = (...features: unknown[]) => ({ features });
const ok = (j: unknown, hits?: { n: number; urls: string[] }) => (async (u: string) => { if (hits) { hits.n++; hits.urls.push(u); } return new Response(JSON.stringify(j)); }) as unknown as typeof fetch;

describe("parsePlaceName", () => {
  it("picks the nearest village, suburb or town, not a street or farther place", () => {
    const j = json(feat("Ulica", 19.2, 42.3, "residential", "highway"), feat("Daleko", 19.3, 42.4, "village"), feat("Golubovci", 19.21, 42.31, "suburb"));
    expect(parsePlaceName(j, 19.2, 42.3)).toBe("Golubovci");
  });
  it("null when nothing fits or the answer is broken", () => {
    expect(parsePlaceName(json(feat("Ulica", 1, 1, "residential", "highway")), 1, 1)).toBeNull();
    expect(parsePlaceName(null, 1, 1)).toBeNull();
  });
  it("very long names are cut", () => {
    expect(parsePlaceName(json(feat("A".repeat(200), 1, 1, "village")), 1, 1)!.length).toBeLessThanOrEqual(48);
  });
});

describe("nearestPlaceName", () => {
  it("sends only the coordinates and asks once per point", async () => {
    const hits = { n: 0, urls: [] as string[] };
    const f = ok(json(feat("Bar", 19.1, 42.1, "town")), hits);
    expect(await nearestPlaceName(19.1001, 42.1001, { doFetch: f })).toBe("Bar");
    expect(await nearestPlaceName(19.1001, 42.1001, { doFetch: f })).toBe("Bar");
    expect(hits.n).toBe(1);
    expect(hits.urls[0]).toContain("/reverse?");
    expect(hits.urls[0]).toMatch(/lat=42\.1001/);
  });
  it("null on failure and the failure is not cached", async () => {
    const down = (async () => { throw new TypeError("offline"); }) as unknown as typeof fetch;
    expect(await nearestPlaceName(19.5, 42.5, { doFetch: down })).toBeNull();
    expect(await nearestPlaceName(19.5, 42.5, { doFetch: ok(json(feat("Plav", 19.5, 42.5, "town"))) })).toBe("Plav");
  });
  it("an aborted call gives null", async () => {
    const ctl = new AbortController();
    ctl.abort();
    const slow = ((_u: string, init?: RequestInit) => new Promise((_r, rej) => init?.signal?.addEventListener("abort", () => rej(new DOMException("x", "AbortError"))))) as unknown as typeof fetch;
    expect(await nearestPlaceName(19.6, 42.6, { doFetch: slow, signal: ctl.signal })).toBeNull();
  });
});
