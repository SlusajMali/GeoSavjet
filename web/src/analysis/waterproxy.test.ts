import { describe, expect, it, vi } from "vitest";
import { bathingTtl, handleHidro, handleKupalista, type ProxyDeps } from "./waterproxy";

const deps = (impl: (url: string, init?: RequestInit) => Promise<Response>): ProxyDeps & { calls: string[] } => {
  const calls: string[] = [];
  return {
    calls,
    fetch: vi.fn(async (i: RequestInfo | URL, init?: RequestInit) => { calls.push(String(i)); return impl(String(i), init); }) as unknown as typeof fetch,
    cache: null,
    waitUntil: () => undefined,
    now: () => new Date("2026-11-10T10:00:00Z"),
  };
};
const req = (path: string, origin?: string, method = "GET") => new Request(`https://geosavjet.pages.dev${path}`, { method, headers: origin ? { origin } : {} });

describe("kupalista proxy", () => {
  it("opens a Montenegrin session, posts the form and returns normalised rounds", async () => {
    const d = deps(async (url, init) => {
      if (url.endsWith("/?lang=me")) return new Response("", { headers: { "set-cookie": "JSESSIONID=ABC; Path=/; HttpOnly" } });
      expect(init?.method).toBe("POST");
      expect((init?.headers as Record<string, string>).cookie).toBe("JSESSIONID=ABC");
      expect(init?.body).toBe("godina=2026");
      return Response.json({ data: [{ id: 1, tekst: "1 (25.05.2026. - 27.05.2026.)" }] });
    });
    const res = await handleKupalista(req("/kupalista/calendar?godina=2026"), "calendar", d);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, lang: "me", data: [{ rb: 1, from: "2026-05-25", to: "2026-05-27" }] });
    expect(res.headers.get("cache-control")).toBe("public, max-age=604800"); // November: off season, 7 days
  });
  it("refuses other origins, other methods, bad parameters and unknown routes", async () => {
    const d = deps(async () => new Response("{}"));
    expect((await handleKupalista(req("/kupalista/calendar?godina=2026", "https://evil.example"), "calendar", d)).status).toBe(403);
    expect((await handleKupalista(req("/kupalista/calendar?godina=2026", undefined, "POST"), "calendar", d)).status).toBe(405);
    expect((await handleKupalista(req("/kupalista/calendar?godina=1999"), "calendar", d)).status).toBe(400);
    expect((await handleKupalista(req("/kupalista/round?godina=2026&rb=77"), "round", d)).status).toBe(400);
    expect((await handleKupalista(req("/kupalista/beach?godina=2026&id=abc"), "beach", d)).status).toBe(400);
    expect((await handleKupalista(req("/kupalista/admin?godina=2026"), "admin", d)).status).toBe(404);
    expect(d.calls).toEqual([]);
  });
  it("accepts the season round (rb = -year) and turns an upstream failure into {ok:false}", async () => {
    const d = deps(async (url) => (url.endsWith("/?lang=me") ? new Response("") : new Response("down", { status: 503 })));
    const res = await handleKupalista(req("/kupalista/round?godina=2026&rb=-2026"), "round", d);
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ ok: false, why: "izvor 503" });
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
  it("caches six hours in season", () => {
    expect(bathingTtl(new Date("2026-07-01T00:00:00Z"))).toBe(21600);
    expect(bathingTtl(new Date("2026-01-01T00:00:00Z"))).toBe(604800);
  });
});

describe("hidro proxy", () => {
  it("parses the station page into a compact series", async () => {
    const html = "var Data_h= {G1:{V:[\n[1794261600000,14.00],\n],Tv:[\n[1794261600000,9.70],\n]}};\nvar Data_m= {G1:{V:[\n[1794262500000,15.00],\n]}};";
    const d = deps(async () => new Response(html));
    const res = await handleHidro(req("/hidro/series?s=10PLVN10"), "series", d);
    expect(res.status).toBe(200);
    const j = await res.json();
    expect(j.data).toMatchObject({ lastMs: 1794262500000, nowV: [1794262500000, 15], nowTv: [1794261600000, 9.7] });
    expect(d.calls[0]).toBe("https://www.meteo.co.me/Hidrologija/aws-graph-h.php?s=10PLVN10");
  });
  it("reports a refused certificate chain as 'tls' so the page can use the snapshot", async () => {
    const d = deps(async () => { throw new Error("SSL certificate error: unable to verify the first certificate"); });
    const res = await handleHidro(req("/hidro/series?s=10DOBR10"), "series", d);
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ ok: false, why: "tls" });
  });
  it("only accepts station codes of the ZHMS pattern", async () => {
    const d = deps(async () => new Response(""));
    expect((await handleHidro(req("/hidro/series?s=../../etc"), "series", d)).status).toBe(400);
    expect((await handleHidro(req("/hidro/series?s=10PLVN10"), "list", d)).status).toBe(404);
    expect(d.calls).toEqual([]);
  });
  it("an empty station page is an error, not an empty success", async () => {
    const d = deps(async () => new Response("<html>nema</html>"));
    expect(await (await handleHidro(req("/hidro/series?s=10DOBR10"), "series", d)).json()).toEqual({ ok: false, why: "nema očitavanja" });
  });
});
