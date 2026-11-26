import { describe, expect, it } from "vitest";
import { loadParcelStatus } from "./cropstatus-feed";

const stac = { features: ["2026-06-02", "2026-06-20", "2026-07-03"].map((d, i) => ({ id: `S${i}`, properties: { datetime: `${d}T09:30:29Z`, "eo:cloud_cover": 5, "s2:processing_baseline": "05.11" } })) };
const poly: [number, number][] = [[19.25, 42.4], [19.25414, 42.4], [19.25414, 42.40198], [19.25, 42.40198]];
const parcel = { id: "p", cropId: "vinova_loza", slug: "podgorica", lon: 19.25, lat: 42.4, createdAt: "2026-01-01", polygon: poly };
const now = () => new Date("2026-07-10T00:00:00Z");

// 7 x 11 x 17 uint16 NPY, every pixel clear vegetation
function npy(): ArrayBuffer {
  const w = 17, h = 11, n = w * h;
  const head = `{'descr': '<u2', 'fortran_order': False, 'shape': (7, ${h}, ${w}), }`;
  const hdr = head + " ".repeat(64 - ((10 + head.length + 1) % 64)) + "\n";
  const out = new Uint8Array(10 + hdr.length + 7 * n * 2);
  out.set([0x93, 0x4e, 0x55, 0x4d, 0x50, 0x59, 1, 0, hdr.length & 255, hdr.length >> 8]);
  out.set(new TextEncoder().encode(hdr), 10);
  const u = new Uint16Array(out.buffer, 10 + hdr.length, 7 * n);
  [1500, 2000, 4500, 3500, 2500, 4, 255].forEach((v, b) => u.fill(v, b * n, (b + 1) * n));
  return out.buffer;
}

const json = (b: unknown) => Promise.resolve(new Response(JSON.stringify(b)));

describe("loadParcelStatus", () => {
  it("builds a series from the scenes it can read, one failed read does not fail it", async () => {
    let bboxCalls = 0;
    const fetchFn = ((url: string) => {
      if (String(url).includes("/stac/")) return json(stac);
      if (!String(url).includes("/data/v1/")) return Promise.resolve(new Response("", { status: 404 }));
      bboxCalls++;
      if (String(url).includes("item=S1")) return Promise.resolve(new Response("x", { status: 500 }));
      return Promise.resolve(new Response(npy()));
    }) as unknown as typeof fetch;
    const s = await loadParcelStatus(parcel, new AbortController().signal, { fetch: fetchFn, now });
    expect(bboxCalls).toBe(3);
    expect(s.checked).toBe(3);
    expect(s.failed).toBe(1);
    expect(s.series.map((p) => p.date)).toEqual(["2026-06-02", "2026-07-03"]);
    expect(s.series[0].ndvi).toBeCloseTo(0.75);
    expect(s.latest?.date).toBe("2026-07-03");
  });
  it("rejects when aborted and leaves no request pending", async () => {
    const ctl = new AbortController();
    let pending = 0;
    const fetchFn = ((url: string, init?: RequestInit) => {
      if (String(url).includes("/stac/")) return json(stac);
      if (!String(url).includes("/data/v1/")) return Promise.resolve(new Response("", { status: 404 }));
      pending++;
      return new Promise((_, rej) => init?.signal?.addEventListener("abort", () => { pending--; rej(new DOMException("aborted", "AbortError")); }));
    }) as unknown as typeof fetch;
    const p = loadParcelStatus(parcel, ctl.signal, { fetch: fetchFn, now });
    await new Promise((r) => setTimeout(r, 20));
    expect(pending).toBeGreaterThan(0);
    ctl.abort();
    await expect(p).rejects.toThrow();
    expect(pending).toBe(0);
  });
  it("rejects at once on an already aborted signal without a request", async () => {
    const ctl = new AbortController();
    ctl.abort();
    let calls = 0;
    const fetchFn = (() => { calls++; return json(stac); }) as unknown as typeof fetch;
    await expect(loadParcelStatus(parcel, ctl.signal, { fetch: fetchFn, now })).rejects.toThrow();
    expect(calls).toBe(0);
  });
  it("gives a drought answer only while the newest scene is at most 30 days old", async () => {
    // scenes a year apart: NDMI of this pixel set is constant, so use the balance dep and a lower NDMI now via same npy: expect false, not null
    const two = { features: ["2025-07-03", "2026-07-03"].map((d, i) => ({ id: `Y${i}`, properties: { datetime: `${d}T09:30:29Z`, "eo:cloud_cover": 5, "s2:processing_baseline": "05.11" } })) };
    const fetchFn = ((url: string) => {
      if (String(url).includes("/stac/")) return json(two);
      return Promise.resolve(new Response(npy()));
    }) as unknown as typeof fetch;
    const rain = async () => -60;
    const fresh = await loadParcelStatus(parcel, new AbortController().signal, { fetch: fetchFn, now, rainMinusEt0: rain });
    expect(fresh.drought).toBe(false); // evaluated: NDMI unchanged year on year
    const stale = await loadParcelStatus(parcel, new AbortController().signal, { fetch: fetchFn, now: () => new Date("2026-08-20T00:00:00Z"), rainMinusEt0: rain });
    expect(stale.drought).toBeNull();
  });
});
