import { describe, expect, it, vi } from "vitest";
import { createGeoClient, readStream, toReply } from "./geo";
import { NO_DATA, NO_DATA_LEGACY, OFF_TOPIC } from "./guard";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const sse = (events: unknown[]) =>
  new Response(events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(""), { headers: { "content-type": "text/event-stream" } });

describe("GEO client", () => {
  it("posts question, section, context and history; reads a JSON answer (local FastAPI backend)", async () => {
    const f = vi.fn(async () => json({ answer: "Pouzdanost je visoka.", sources: [{ title: "Dokument", url: "https://x" }], refused: false }));
    const geo = createGeoClient("http://geo.test", f as unknown as typeof fetch);
    const a = await geo.ask({ question: "Šta je pouzdanost?", section: "poljoprivreda", context: { crop: "Vinova loza", score: 70 }, history: [] });
    expect(a).toMatchObject({ kind: "answer", answer: "Pouzdanost je visoka." });
    expect(a.sources).toHaveLength(1);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://geo.test/ask");
    expect(JSON.parse(init.body as string)).toMatchObject({ section: "poljoprivreda", topic: "pretraga", stream: true, context: { score: 70 } });
  });

  it("streams deltas and ends with the server's final reply", async () => {
    const seen: string[] = [];
    const geo = createGeoClient("/geo", (async () => sse([
      { type: "delta", t: "Maslina " }, { type: "delta", t: "strada na mrazu [1]." },
      { type: "done", kind: "answer", answer: "Maslina strada na mrazu [1].", sources: [{ n: 1, title: "FAO" }] },
    ])) as unknown as typeof fetch);
    const a = await geo.ask({ question: "Mraz i maslina?", section: "poljoprivreda" }, (t) => seen.push(t));
    expect(seen).toEqual(["Maslina ", "Maslina strada na mrazu [1]."]);
    expect(a).toEqual({ kind: "answer", answer: "Maslina strada na mrazu [1].", sources: [{ n: 1, title: "FAO" }] });
  });

  it("reports a general-knowledge answer early and keeps its note", async () => {
    const kinds: string[] = [];
    const geo = createGeoClient("/geo", (async () => sse([
      { type: "meta", kind: "general" }, { type: "delta", t: "Jabuka voli umjerenu klimu." },
      { type: "done", kind: "general", answer: "Jabuka voli umjerenu klimu.", sources: [], note: "Ovo je opšte znanje." },
    ])) as unknown as typeof fetch);
    const a = await geo.ask({ question: "Jabuka visina?", section: "poljoprivreda" }, undefined, undefined, (k) => kinds.push(k));
    expect(kinds).toEqual(["general"]);
    expect(a).toMatchObject({ kind: "general", note: "Ovo je opšte znanje." });
    expect(toReply({ answer: NO_DATA_LEGACY }).kind).toBe("nodata");
  });

  it("keeps the archive flag only on real answers", () => {
    expect(toReply({ kind: "answer", answer: "Da [1].", sources: [], fromCache: true })).toMatchObject({ fromCache: true });
    expect(toReply({ kind: "answer", answer: "Da [1].", sources: [{ n: 1, title: "Kruška", url: "https://bs.wikipedia.org/wiki/K", web: true }] }).sources[0]).toMatchObject({ web: true });
    expect(toReply({ kind: "answer", answer: "Da [1].", sources: [] })).not.toHaveProperty("fromCache");
    expect(toReply({ kind: "busy", answer: "x", fromCache: true })).not.toHaveProperty("fromCache");
  });

  it("an SSE error event becomes a typed reply", async () => {
    const body = new Response(`data: ${JSON.stringify({ type: "error", kind: "daily", answer: "GEO je za danas iskoristio dnevni limit, pokušajte sutra." })}\n\n`).body!;
    expect((await readStream(body)).kind).toBe("daily");
  });

  it("maps old refusals, the no-data line, 429 and network errors", async () => {
    expect(toReply({ answer: "To nema veze s ovom pretragom, pa ne mogu odgovoriti.", refused: true })).toMatchObject({ kind: "offtopic", answer: OFF_TOPIC });
    expect(toReply({ answer: NO_DATA, refused: false }).kind).toBe("nodata");
    expect(toReply({ answer: "Previše pitanja." }, 429).kind).toBe("limit");
    const geo = createGeoClient("/geo", (async () => { throw new TypeError("fetch failed"); }) as unknown as typeof fetch);
    expect((await geo.ask({ question: "x y", section: "opste" })).kind).toBe("down");
  });

  it("cuts a stream that stalls after the headers (the timeout runs until the body is read)", async () => {
    vi.useFakeTimers();
    try {
      const fetchStall = (async (_u: string, init: RequestInit) => {
        const body = new ReadableStream({ start(c) { init.signal?.addEventListener("abort", () => c.error(new Error("aborted"))); } });
        return new Response(body, { headers: { "content-type": "text/event-stream" } });
      }) as unknown as typeof fetch;
      const p = createGeoClient("/geo", fetchStall).ask({ question: "x y", section: "opste" });
      await vi.advanceTimersByTimeAsync(91_000);
      expect((await p).kind).toBe("down");
    } finally {
      vi.useRealTimers();
    }
  });

  it("health tells ready, nokey, region, daily and down apart", async () => {
    const mk = (f: unknown) => createGeoClient("/geo", f as typeof fetch);
    expect(await mk(async () => json({ ok: true, key: true, region: true, model_service: true })).health()).toBe("ready");
    expect(await mk(async () => json({ ok: true, key: false })).health()).toBe("nokey");
    expect(await mk(async () => json({ ok: true, key: true, region: false })).health()).toBe("region");
    expect(await mk(async () => json({ ok: true, key: true, daily: true })).health()).toBe("daily");
    expect(await mk(async () => json({ ok: true, model_service: false })).health()).toBe("down");
    expect(await mk(async () => { throw new TypeError("fetch failed"); }).health()).toBe("down");
  });
});
