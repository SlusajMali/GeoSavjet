// Free keyless web lookup (Wikipedia): mocked fetch, no network.
import { describe, expect, it } from "vitest";
import { WEB_CACHE_DAYS, WIKIS, webLookup, wikiUrl } from "./web";

const page = (title: string, extract: string) => ({ title, extract, fullurl: `https://bs.wikipedia.org/wiki/${encodeURIComponent(title)}`, index: 1 });
const reply = (pages: unknown[]) => new Response(JSON.stringify({ query: { pages } }), { headers: { "content-type": "application/json" } });
const none = () => new Response(JSON.stringify({ batchcomplete: true }), { headers: { "content-type": "application/json" } });

function memCache(): Cache & { store: Map<string, Response>; puts: Response[] } {
  const store = new Map<string, Response>();
  const puts: Response[] = [];
  return {
    store, puts,
    match: async (r: Request) => store.get(r.url)?.clone(),
    put: async (r: Request, res: Response) => { puts.push(res.clone()); store.set(r.url, res); },
  } as unknown as Cache & { store: Map<string, Response>; puts: Response[] };
}

describe("webLookup", () => {
  it("asks one wiki at a time, in order, and stops at the first that has a relevant page", async () => {
    const urls: string[] = [];
    const f = (async (u: string) => {
      urls.push(u);
      return u.startsWith("https://hr.") ? reply([page("Maslina", "Maslina je drvo koje se uzgaja u Sredozemlju.")]) : none();
    }) as unknown as typeof fetch;
    const r = await webLookup("Kako raste maslina?", { fetch: f, cache: null });
    expect(urls.map((u) => new URL(u).hostname)).toEqual([`${WIKIS[0]}.wikipedia.org`, `${WIKIS[1]}.wikipedia.org`]);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ title: "Maslina" });
    expect(r[0].url).toMatch(/^https:\/\/bs\.wikipedia\.org\//);
  });

  it("sends a descriptive User-Agent and only the question text", async () => {
    let init: RequestInit | undefined; let url = "";
    const f = (async (u: string, i: RequestInit) => { url = u; init = i; return none(); }) as unknown as typeof fetch;
    await webLookup("Kako raste maslina?", { fetch: f, cache: null });
    expect((init!.headers as Record<string, string>)["user-agent"]).toMatch(/GeoSavjet/);
    expect(url).toContain("maslina");
    expect(url).not.toMatch(/cf-connecting|ip=/i);
  });

  it("returns at most 2 short extracts and drops pages that share no word with the question", async () => {
    const f = (async () => reply([
      page("Maslina", "x".repeat(2000) + " maslina"),
      page("Maslinovo ulje", "Ulje od masline."),
      page("Maslinik", "Treći."),
      page("Fudbal", "Sport s loptom."),
    ])) as unknown as typeof fetch;
    const r = await webLookup("maslina", { fetch: f, cache: null });
    expect(r.length).toBe(2);
    expect(r.every((s) => s.extract.length <= 600)).toBe(true);
    expect(r.map((s) => s.title)).not.toContain("Fudbal");
  });

  it("fails open: network error, bad status, bad JSON and a timeout give an empty list", async () => {
    expect(await webLookup("maslina", { fetch: (async () => { throw new Error("x"); }) as unknown as typeof fetch, cache: null })).toEqual([]);
    expect(await webLookup("maslina", { fetch: (async () => new Response("no", { status: 503 })) as unknown as typeof fetch, cache: null })).toEqual([]);
    expect(await webLookup("maslina", { fetch: (async () => new Response("<html>")) as unknown as typeof fetch, cache: null })).toEqual([]);
    const hang = ((_u: string, i: RequestInit) => new Promise((_, rej) => i.signal!.addEventListener("abort", () => rej(new Error("aborted"))))) as unknown as typeof fetch;
    const t0 = Date.now();
    expect(await webLookup("maslina", { fetch: hang, cache: null, timeoutMs: 40 })).toEqual([]);
    expect(Date.now() - t0).toBeLessThan(1000);
  });

  it("caches a successful lookup for 7 days and serves the second one without a request", async () => {
    const cache = memCache();
    let calls = 0;
    const f = (async () => { calls++; return reply([page("Maslina", "Maslina je drvo.")]); }) as unknown as typeof fetch;
    const a = await webLookup("Kako raste maslina?", { fetch: f, cache });
    const b = await webLookup("kako RASTE maslina?!", { fetch: f, cache }); // other case and punctuation, same cache key
    expect(calls).toBe(1);
    expect(b).toEqual(a);
    expect(cache.puts[0].headers.get("cache-control")).toBe(`public, max-age=${WEB_CACHE_DAYS * 86400}`);
  });

  it("does not cache errors", async () => {
    const cache = memCache();
    await webLookup("maslina", { fetch: (async () => { throw new Error("x"); }) as unknown as typeof fetch, cache });
    expect(cache.puts).toHaveLength(0);
  });

  it("wikiUrl asks for intro extracts of the top search hits", () => {
    const u = new URL(wikiUrl("bs", "maslina"));
    expect(u.hostname).toBe("bs.wikipedia.org");
    expect(u.searchParams.get("generator")).toBe("search");
    expect(u.searchParams.get("prop")).toContain("extracts");
  });
});
