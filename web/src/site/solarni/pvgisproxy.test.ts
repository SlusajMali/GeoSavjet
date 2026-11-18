import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onRequest } from "../../../functions/pvgis/[[path]]";

const store = new Map<string, Response>();
const fakeCache = {
  match: async (r: Request) => store.get(r.url)?.clone(),
  put: async (r: Request, res: Response) => void store.set(r.url, res),
};
const call = (headers: Record<string, string>, host = "https://geosavjet.pages.dev") =>
  onRequest({ request: new Request(`${host}/pvgis/PVcalc?lat=42.4&lon=19.2`, { headers }), params: { path: "PVcalc" }, waitUntil: () => {} });

beforeEach(() => {
  store.clear();
  vi.stubGlobal("caches", { default: fakeCache });
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
});
afterEach(() => vi.unstubAllGlobals());

describe("pvgis proxy guards", () => {
  it("rejects requests without our Origin or Referer", async () => {
    expect((await call({})).status).toBe(403);
    expect((await call({ origin: "https://evil.example" })).status).toBe(403);
    expect((await call({ referer: "https://evil.example/x" })).status).toBe(403);
  });
  it("accepts our Referer and local dev", async () => {
    expect((await call({ referer: "https://geosavjet.pages.dev/solarni.html" })).status).toBe(200);
    expect((await call({}, "http://127.0.0.1:5173")).status).toBe(200);
  });
  it("limits upstream calls per IP and minute", async () => {
    const h = { referer: "https://geosavjet.pages.dev/", "cf-connecting-ip": "1.2.3.4" };
    let last = 200;
    for (let i = 0; i < 25; i++) {
      store.delete("https://geosavjet.pages.dev/pvgis/PVcalc?lat=42.4&lon=19.2"); // force a cache miss
      last = (await call(h)).status;
    }
    expect(last).toBe(429);
  });
});
