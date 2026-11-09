// Method questions ("koliko precizno...", "kako računate...", "zašto je ovo mjesto najbolje") must reach the site's own
// method documents (backend/data/own_docs/metod_*.md) before any outside source, on the fixture index and on the real
// exported index (web/public/geo/index.bin, BM25 path: the Pages Function without Workers AI has no query vectors).
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { methodQuestion, methodTool } from "../guard";
import { handleGeo, type Deps } from "./handler";
import { memoryCounter } from "./limits";
import { systemPrompt } from "./prompt";
import { GeoIndex, METHOD_DOC, isOwnDoc } from "./retrieval";

const buf = (p: string) => { const b = readFileSync(p); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const fx = (n: string) => resolve(import.meta.dirname, "__fixtures__", n);
const REAL = resolve(import.meta.dirname, "../../../public/geo/index.bin");

describe("method intent", () => {
  it("recognises questions about how the tools work", () => {
    for (const q of [
      "koliko precizno mogu da nađem najbolju parcelu za vinovu lozu",
      "zašto je ovo mjesto najbolje za solarnu elektranu",
      "kako računate potražnju za kafić",
      "Koliko je pouzdana ocjena?",
      "Koja je rezolucija ćelija?",
      "Odakle su podaci i iz koje godine?",
    ]) expect(methodQuestion(q), q).toBe(true);
    for (const q of ["Koliko je maslina osjetljiva na mraz?", "Kada se bere šljiva?", "Šta je NDVI?"]) expect(methodQuestion(q), q).toBe(false);
  });

  it("finds the tool from the question, else from the page", () => {
    expect(methodTool("koliko precizno mogu da nađem najbolju parcelu za vinovu lozu", "opste")).toBe("poljoprivreda");
    expect(methodTool("zašto je ovo mjesto najbolje za solarnu elektranu", "poljoprivreda")).toBe("solarni");
    expect(methodTool("kako računate potražnju za kafić", "solarni")).toBe("poslovna");
    expect(methodTool("zašto je ovo mjesto najbolje?", "voda")).toBe("voda");
    expect(methodTool("zašto je ovo mjesto najbolje?", "opste")).toBeNull();
  });

  it("adds the method rules to the prompt only for method questions", () => {
    expect(systemPrompt(false, true)).toContain("NAŠEM alatu");
    expect(systemPrompt(false, false)).not.toContain("NAŠEM alatu");
    expect(systemPrompt(true, true)).toContain("NEMA_PODATKA"); // risky rules stay
  });
});

describe("own documents first, fixture index", () => {
  const mini = () => new GeoIndex(buf(fx("mini-index.bin")), buf(fx("mini-vectors.bin")));
  it("boosts the site's own document above outside sources", () => {
    const idx = mini();
    const q = "maslina osjetljiva na mraz, a prinos?";
    expect(idx.search(q, { k: 3 }).hits[0].doc).not.toBe("alati.md");
    const r = idx.search(q, { k: 3, own: {} });
    expect(r.hits[0].doc).toBe("alati.md");
    expect(r.evidence).toBe(true);
  });
  it("adds the preferred method document even without shared words", () => {
    const r = mini().search("zašto baš ovdje?", { k: 3, own: { prefer: "alati.md" } });
    expect(r.hits.map((h) => h.doc)).toContain("alati.md");
    expect(r.evidence).toBe(true);
  });
});

describe.skipIf(!existsSync(REAL))("own documents first, real index", () => {
  const idx = existsSync(REAL) ? new GeoIndex(buf(REAL)) : (null as unknown as GeoIndex);
  const cases: [question: string, section: string][] = [
    ["koliko precizno mogu da nađem najbolju parcelu za vinovu lozu", "opste"],
    ["zašto je ovo mjesto najbolje za solarnu elektranu", "solarni"],
    ["kako računate potražnju za kafić", "poslovna"],
    ["koliko je pouzdan prikaz hlorofila u jezeru", "voda"],
    ["zašto je ovo mjesto najbolje?", "solarni"],
  ];
  it("has a method document for every tool", () => {
    for (const doc of Object.values(METHOD_DOC)) expect(idx.chunksOf(doc).length, doc).toBeGreaterThan(0);
  });
  for (const [q, section] of cases) {
    it(`"${q}" (${section}) ranks the tool's method document first`, () => {
      const tool = methodTool(q, section)!;
      const r = idx.search(q, { k: 5, own: { prefer: METHOD_DOC[tool] } });
      expect(r.hits[0].doc).toBe(METHOD_DOC[tool]);
      expect(r.hits.filter((h) => isOwnDoc(h.doc)).length).toBeGreaterThanOrEqual(3);
      expect(r.evidence).toBe(true);
    });
  }
  it("leaves ordinary farming questions to the outside sources", () => {
    const r = idx.search("Koliko je maslina osjetljiva na mraz?", { k: 4 });
    expect(r.hits.some((h) => !isOwnDoc(h.doc))).toBe(true);
  });
});

describe("handler sends method questions with the method prompt and own sources", () => {
  it("puts the method rules and the GeoSavjet document into the model call", async () => {
    let body = "";
    const d: Deps = {
      fetch: (async (_u: string, init: RequestInit) => {
        body = String(init.body);
        return new Response(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: "Prinos se računa unaprijed [1]." }] } }] })}\r\n\r\n`);
      }) as unknown as typeof fetch,
      now: () => Date.UTC(2026, 10, 9, 12),
      loadIndex: async () => new GeoIndex(buf(fx("mini-index.bin")), buf(fx("mini-vectors.bin"))),
      cache: null,
      counter: memoryCounter(() => Date.UTC(2026, 10, 9, 12)),
    };
    const req = new Request("https://geosavjet.pages.dev/geo/ask", {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": "7.7.7.7" },
      body: JSON.stringify({ question: "Kako računate prinos solarnih panela?", section: "solarni" }),
    });
    const res = await handleGeo(req, { GEMINI_API_KEY: "k" }, {}, d);
    expect(await res.json()).toMatchObject({ kind: "answer" });
    expect(body).toContain("NAŠEM alatu");
    expect(body).toContain("GeoSavjet: kako rade alati sajta");
  });

  it("credits an uncited method answer to our own documents only when every number is in them", async () => {
    const run = async (text: string, ip: string) => {
      const d: Deps = {
        fetch: (async () => new Response(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] })}\r\n\r\n`)) as unknown as typeof fetch,
        now: () => Date.UTC(2026, 10, 9, 12),
        loadIndex: async () => new GeoIndex(buf(fx("mini-index.bin")), buf(fx("mini-vectors.bin"))),
        cache: null,
        counter: memoryCounter(() => Date.UTC(2026, 10, 9, 12)),
      };
      const req = new Request("https://geosavjet.pages.dev/geo/ask", {
        method: "POST",
        headers: { "content-type": "application/json", "cf-connecting-ip": ip },
        body: JSON.stringify({ question: "Kako računate prinos solarnih panela?", section: "solarni" }),
      });
      return (await (await handleGeo(req, { GEMINI_API_KEY: "k" }, {}, d)).json()) as { kind: string; sources: { title: string }[] };
    };
    const ok = await run("Prinos u kWh po kWp računa se unaprijed fizičkim modelom.", "8.8.8.1");
    expect(ok.kind).toBe("answer");
    expect(ok.sources.map((s) => s.title)).toEqual(["GeoSavjet: kako rade alati sajta"]);
    const odd = await run("Prinos je okvirno 1450 kWh po kWp.", "8.8.8.2"); // 1450 is not in the excerpts
    expect(odd.kind).toBe("general");
  });
});
