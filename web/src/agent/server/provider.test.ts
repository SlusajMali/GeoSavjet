// Model choice and the fallback list: a per-minute 429 on one Gemini model moves on to the next one.
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_MODELS } from "./gemini";
import { FIRST_TOKEN_MS, pickProvider } from "./provider";

const sse = (t: string) =>
  new Response(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: t }] } }] })}\r\n\r\n`, { headers: { "content-type": "text/event-stream" } });
const quota = (kind: "PerMinute" | "PerDay") =>
  new Response(JSON.stringify({ error: { status: "RESOURCE_EXHAUSTED", message: `Quota exceeded for metric generate_requests_per_model_${kind}` } }), { status: 429 });

/** a fetch that answers per model name found in the URL, and records the order of the calls */
function fake(answers: Record<string, () => Response>) {
  const seen: string[] = [];
  const f = (async (url: string) => {
    const model = /models\/([^:]+):/.exec(url)![1];
    seen.push(model);
    return answers[model]();
  }) as unknown as typeof fetch;
  return { f, seen };
}

async function collect(gen: AsyncGenerator<{ text: string }>) {
  let out = "";
  for await (const p of gen) out += p.text;
  return out;
}

describe("pickProvider models", () => {
  it("uses the explicit default list when nothing is set", () => {
    const p = pickProvider({ GEMINI_API_KEY: "k" });
    expect(p.models).toEqual(DEFAULT_MODELS);
    expect(p.model).toBe(DEFAULT_MODELS[0]);
    expect(DEFAULT_MODELS).toEqual(["gemini-3.5-flash-lite", "gemini-3.6-flash"]); // fast model first (owner choice)
  });

  it("reads a comma-separated GEMINI_MODELS, trimmed, without empties or duplicates", () => {
    const p = pickProvider({ GEMINI_API_KEY: "k", GEMINI_MODELS: " gemini-a , gemini-b,,gemini-a " });
    expect(p.models).toEqual(["gemini-a", "gemini-b"]);
  });

  it("a single GEMINI_MODEL still works and comes first", () => {
    expect(pickProvider({ GEMINI_API_KEY: "k", GEMINI_MODEL: "gemini-x" }).models).toEqual(["gemini-x"]);
  });
});

describe("model fallback", () => {
  afterEach(() => vi.useRealTimers());

  it("tries the next model after a per-minute 429", async () => {
    const { f, seen } = fake({ a: () => quota("PerMinute"), b: () => sse("Da [1].") });
    const p = pickProvider({ GEMINI_API_KEY: "k", GEMINI_MODELS: "a,b" });
    expect(await collect(p.stream({ system: "s", user: "u", fetch: f }))).toBe("Da [1].");
    expect(seen).toEqual(["a", "b"]);
  });

  it("also moves on after a per-day 429 of one model (quotas are per model)", async () => {
    const { f, seen } = fake({ a: () => quota("PerDay"), b: () => sse("ok") });
    const p = pickProvider({ GEMINI_API_KEY: "k", GEMINI_MODELS: "a,b" });
    expect(await collect(p.stream({ system: "s", user: "u", fetch: f }))).toBe("ok");
    expect(seen).toEqual(["a", "b"]);
  });

  it("throws the last limit error when every model is out of quota", async () => {
    const { f, seen } = fake({ a: () => quota("PerMinute"), b: () => quota("PerDay") });
    const p = pickProvider({ GEMINI_API_KEY: "k", GEMINI_MODELS: "a,b" });
    await expect(collect(p.stream({ system: "s", user: "u", fetch: f }))).rejects.toMatchObject({ kind: "limit", message: expect.stringContaining("PerDay") });
    expect(seen).toEqual(["a", "b"]);
  });

  it("moves on after a 503 high-demand answer too", async () => {
    const { f, seen } = fake({ a: () => new Response('{"error":{"status":"UNAVAILABLE"}}', { status: 503 }), b: () => sse("ok") });
    const p = pickProvider({ GEMINI_API_KEY: "k", GEMINI_MODELS: "a,b" });
    expect(await collect(p.stream({ system: "s", user: "u", fetch: f }))).toBe("ok");
    expect(seen).toEqual(["a", "b"]);
  });

  it("gives up on a model that sends nothing for too long and tries the next", async () => {
    vi.useFakeTimers();
    const seen: string[] = [];
    const f = ((url: string, init: RequestInit) => {
      const model = /models\/([^:]+):/.exec(url)![1];
      seen.push(model);
      if (model === "b") return Promise.resolve(sse("ok"));
      return new Promise<Response>((_, reject) => init.signal!.addEventListener("abort", () => reject(new Error("aborted"))));
    }) as unknown as typeof fetch;
    const p = pickProvider({ GEMINI_API_KEY: "k", GEMINI_MODELS: "a,b" });
    const out = collect(p.stream({ system: "s", user: "u", fetch: f }));
    await vi.advanceTimersByTimeAsync(FIRST_TOKEN_MS + 5);
    expect(await out).toBe("ok");
    expect(seen).toEqual(["a", "b"]);
  });

  it("does not fall back on other errors", async () => {
    const { f, seen } = fake({ a: () => new Response("oops", { status: 500 }), b: () => sse("ok") });
    const p = pickProvider({ GEMINI_API_KEY: "k", GEMINI_MODELS: "a,b" });
    await expect(collect(p.stream({ system: "s", user: "u", fetch: f }))).rejects.toMatchObject({ kind: "down" });
    expect(seen).toEqual(["a"]);
  });
});
