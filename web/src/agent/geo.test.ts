import { describe, expect, it, vi } from "vitest";
import { createGeoClient, GeoUnavailable } from "./geo";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("GEO client", () => {
  it("posts the question with topic and context and returns the answer", async () => {
    const f = vi.fn(async () => json({ answer: "Pouzdanost je visoka.", sources: [{ title: "Dokument", url: "https://x" }], refused: false }));
    const geo = createGeoClient("http://geo.test", f as unknown as typeof fetch);
    const a = await geo.ask("Šta je pouzdanost?", "pretraga", { crop: "Vinova loza", municipality: "Podgorica", score: 70 });
    expect(a.answer).toBe("Pouzdanost je visoka.");
    expect(a.sources).toHaveLength(1);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://geo.test/ask");
    expect(JSON.parse(init.body as string)).toMatchObject({ topic: "pretraga", context: { score: 70 } });
  });

  it("keeps the readable answer of a rate limit", async () => {
    const geo = createGeoClient("http://geo.test", (async () => json({ answer: "Previše pitanja.", sources: [], refused: false }, 429)) as unknown as typeof fetch);
    expect((await geo.ask("x", "kultura")).answer).toBe("Previše pitanja.");
  });

  it("throws GeoUnavailable when the backend does not answer", async () => {
    const geo = createGeoClient("http://geo.test", (async () => { throw new TypeError("fetch failed"); }) as unknown as typeof fetch);
    await expect(geo.ask("x", "kultura")).rejects.toBeInstanceOf(GeoUnavailable);
    expect(await geo.available()).toBe(false);
  });

  it("probe tells ready, waking and down apart", async () => {
    const mk = (f: unknown) => createGeoClient("http://geo.test", f as typeof fetch);
    expect(await mk(async () => json({ ok: true, model_service: true })).probe()).toBe("ready");
    expect(await mk(async () => json({ ok: true, model_service: false })).probe()).toBe("down");
    expect(await mk(async () => { throw new TypeError("fetch failed"); }).probe()).toBe("waking");
  });
});
