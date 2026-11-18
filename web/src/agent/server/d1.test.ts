import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { d1Shim } from "./__fixtures__/d1-shim";
import { LOCK_STALE_MS, WAIT_MAX_MS, answerStore } from "./answers";
import { handleGeo, type Deps, type Env } from "./handler";
import { d1Counter, limitConfig, memoryCounter, resetBurst, takeQuota } from "./limits";
import { GeoIndex } from "./retrieval";

describe("D1 quota counters", () => {
  beforeEach(() => resetBurst());
  const T0 = Date.UTC(2026, 10, 9, 12);

  it("counts atomically, and an expired row starts again at 1", async () => {
    const db = d1Shim();
    let now = T0;
    const c = d1Counter(db, () => now);
    expect(await Promise.all([c.add("k", 100), c.add("k", 100), c.add("k", 100)])).toEqual([1, 2, 3]);
    expect(await c.get("k")).toBe(3);
    now += 101_000;
    expect(await c.get("k")).toBe(0);
    expect(await c.add("k", 100)).toBe(1);
  });

  it("enforces the visitor and the daily caps", async () => {
    const c = d1Counter(d1Shim(), () => T0);
    const cfg = { perIpPerHour: 2, dailyCap: 3, perMinute: 99 };
    expect(await takeQuota(c, "a", T0, cfg)).toBe("ok");
    expect(await takeQuota(c, "a", T0, cfg)).toBe("ok");
    expect(await takeQuota(c, "a", T0, cfg)).toBe("limit");
    expect(await takeQuota(c, "b", T0, cfg)).toBe("ok");
    expect(await takeQuota(c, "c", T0, cfg)).toBe("daily");
  });

  it("a D1 outage falls back to memory counting, it never lifts the caps", async () => {
    const db = d1Shim();
    db.fail = true;
    const c = d1Counter(db, () => T0);
    const cfg = { ...limitConfig({}), perIpPerHour: 2, perMinute: 99 };
    const r = [];
    for (let i = 0; i < 4; i++) r.push(await takeQuota(c, "outage-visitor", T0, cfg));
    expect(r).toEqual(["ok", "ok", "limit", "limit"]);
  });
});

// ---- answer archive and lock ----------------------------------------------------------------------------------

const buf = (n: string) => { const b = readFileSync(resolve(import.meta.dirname, "__fixtures__", n)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const geminiSse = (t: string) =>
  new Response(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: t }] } }] })}\r\n\r\n`, { headers: { "content-type": "text/event-stream" } });
const Q = { question: "Koliko je maslina osjetljiva na mraz?", section: "poljoprivreda" };
const ask = (body: unknown = Q, ip = "1.2.3.4") =>
  new Request("https://geosavjet.pages.dev/geo/ask", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json", "cf-connecting-ip": ip } });

function setup(answer = "Maslina je osjetljiva na mraz [1].") {
  const db = d1Shim();
  const st = { now: Date.UTC(2026, 10, 9, 12), built: "b1", calls: 0, status: 200 };
  const deps: Deps = {
    fetch: (async () => { st.calls++; return st.status === 200 ? geminiSse(answer) : new Response("oops", { status: st.status }); }) as unknown as typeof fetch,
    now: () => st.now,
    loadIndex: async () => { const i = new GeoIndex(buf("mini-index.bin"), buf("mini-vectors.bin")); i.header.built = st.built; return i; },
    cache: null,
    counter: memoryCounter(() => st.now),
  };
  const env: Env = { GEMINI_API_KEY: "k", GEO_DB: db };
  const run = async (body: unknown = Q) => (await handleGeo(ask(body), env, {}, deps)).json() as Promise<Record<string, unknown>>;
  const rows = (sql: string) => db.raw.prepare(sql).all() as Record<string, unknown>[];
  return { db, st, deps, env, run, rows };
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("D1 answer archive", () => {
  beforeEach(() => resetBurst());

  it("a repeated question is answered from D1 without a model call", async () => {
    const t = setup();
    expect(await t.run()).toMatchObject({ kind: "answer" });
    await sleep(80);
    expect(t.rows("SELECT key FROM answers")).toHaveLength(1);
    expect(t.rows("SELECT key FROM locks")).toHaveLength(0);
    const again = await t.run({ question: "koliko je MASLINA osjetljiva na mraz?", section: "poljoprivreda" });
    expect(again).toMatchObject({ kind: "answer", fromCache: true, answer: "Maslina je osjetljiva na mraz [1]." });
    expect(t.st.calls).toBe(1);
  });

  it("stores only the masked question: no email, no IP, no visitor hash", async () => {
    const t = setup();
    await t.run({ question: "Maslina i mraz, javite na marko@example.com?", section: "poljoprivreda" });
    await sleep(80);
    const dump = JSON.stringify(t.rows("SELECT * FROM answers"));
    expect(dump).not.toContain("marko@example.com");
    expect(dump).not.toContain("1.2.3.4");
  });

  it("never stores fixed lines or failures, and releases the lock after a failure", async () => {
    const t = setup();
    t.st.status = 500;
    expect(await t.run()).toMatchObject({ kind: "down" });
    await sleep(80);
    expect(t.rows("SELECT key FROM answers")).toHaveLength(0);
    expect(t.rows("SELECT key FROM locks")).toHaveLength(0);
    t.st.status = 200;
    expect(await t.run()).toMatchObject({ kind: "answer" });
  });

  it("another isolate holds the lock: wait for its answer, no model call", async () => {
    const t = setup();
    const first = await t.run(); // fills the archive, learn the key
    await sleep(80);
    const row = t.rows("SELECT * FROM answers")[0];
    t.db.raw.exec("DELETE FROM answers");
    t.db.raw.prepare("INSERT INTO locks (key, started) VALUES (?, ?)").run(row.key as string, t.st.now);
    setTimeout(() => {
      t.db.raw.prepare("INSERT INTO answers (key, source_version, section, question, answer_json, created, expires) VALUES (?,?,?,?,?,?,?)")
        .run(row.key as string, row.source_version as string, "poljoprivreda", "q", JSON.stringify(first), 0, 9e9);
      t.db.raw.exec("DELETE FROM locks");
    }, 150);
    const calls = t.st.calls;
    expect(await t.run()).toMatchObject({ kind: "answer", fromCache: true });
    expect(t.st.calls).toBe(calls);
  });

  it("the lock holder gave up without an answer: ask the model yourself", async () => {
    const t = setup();
    await t.run();
    await sleep(80);
    const row = t.rows("SELECT key FROM answers")[0];
    t.db.raw.exec("DELETE FROM answers");
    t.db.raw.prepare("INSERT INTO locks (key, started) VALUES (?, ?)").run(row.key as string, t.st.now);
    setTimeout(() => t.db.raw.exec("DELETE FROM locks"), 100);
    const calls = t.st.calls;
    expect(await t.run()).toMatchObject({ kind: "answer" });
    expect(t.st.calls).toBe(calls + 1);
  });

  it("a stale lock (older than LOCK_STALE_MS) is ignored", async () => {
    const t = setup();
    expect(await answerStore(t.db, () => t.st.now).claim("k")).toBe(true);
    expect(await answerStore(t.db, () => t.st.now).claim("k")).toBe(false);
    expect(await answerStore(t.db, () => t.st.now + LOCK_STALE_MS + 1000).claim("k")).toBe(true);
    expect(LOCK_STALE_MS).toBeGreaterThan(WAIT_MAX_MS);
    expect(WAIT_MAX_MS).toBeGreaterThanOrEqual(25_000);
  });

  it("a new source version or the 30-day TTL makes an archived answer unreachable", async () => {
    const t = setup();
    await t.run();
    await sleep(80);
    t.st.built = "b2";
    await t.run();
    expect(t.st.calls).toBe(2);
    await sleep(80);
    t.st.now += 31 * 86_400_000;
    await t.run();
    expect(t.st.calls).toBe(3);
  });

  it("purge removes expired and old-version rows", async () => {
    const t = setup();
    await t.run();
    await sleep(80);
    t.st.built = "b2";
    await t.run();
    await sleep(80);
    expect(t.rows("SELECT key FROM answers")).toHaveLength(2);
    const newest = (t.rows("SELECT source_version FROM answers ORDER BY created DESC, rowid DESC")[0].source_version) as string;
    await answerStore(t.db, () => t.st.now).purge(newest);
    expect(t.rows("SELECT key FROM answers")).toHaveLength(2); // the older version is kept for 2 days
    await answerStore(t.db, () => t.st.now + 3 * 86_400_000).purge(newest);
    expect(t.rows("SELECT key FROM answers")).toHaveLength(1);
  });

  it("D1 down: GEO still answers", async () => {
    const t = setup();
    t.db.fail = true;
    expect(await t.run()).toMatchObject({ kind: "answer", answer: "Maslina je osjetljiva na mraz [1]." });
  });

  it("without GEO_DB nothing changes", async () => {
    const t = setup();
    delete t.env.GEO_DB;
    await t.run();
    await sleep(80);
    expect(t.rows("SELECT key FROM answers")).toHaveLength(0);
    expect(await t.run()).toMatchObject({ kind: "answer" });
  });
});

// ---- semantic cache, log-only ---------------------------------------------------------------------------------
import { cosine, entitiesOf, quantise } from "./answers";

describe("semantic cache (log-only)", () => {
  beforeEach(() => resetBurst());
  const dims = new GeoIndex(buf("mini-index.bin"), buf("mini-vectors.bin")).queryDims;
  /** a unit vector pointing mostly along axis `a`, tilted by `tilt` towards axis 1 */
  const vec = (a: number, tilt = 0) => { const v = new Array(dims).fill(0); v[a] = 1; v[1] += tilt; return v; };
  const withAi = (t: ReturnType<typeof setup>, byText: Record<string, number[]>) => {
    t.env.AI = { run: async (_m: string, input: unknown) => ({ shape: [1, dims], data: [byText[(input as { text: string[] }).text[0]] ?? vec(5)] }) };
  };
  const A = "Koliko je maslina osjetljiva na mraz?";
  const B = "Koliko mraza podnosi maslina?";
  const sec = { section: "poljoprivreda" };

  it("entities: crops, places and numbers must agree", () => {
    expect(entitiesOf("Koliko je jabuka osjetljiva na mraz?")).not.toBe(entitiesOf("Koliko je kruška osjetljiva na mraz?"));
    expect(entitiesOf("sadnja na 5 m razmaka")).not.toBe(entitiesOf("sadnja na 50 m razmaka"));
    expect(entitiesOf("maslina u Baru")).toBe(entitiesOf("masline u Baru?"));
    expect(entitiesOf("jabuke u Beranama")).toBe(entitiesOf("jabuka u Beranama"));
  });

  it("cosine of int8 vectors", () => {
    expect(cosine(quantise([1, 0]), quantise([1, 0]))).toBeCloseTo(1);
    expect(cosine(quantise([1, 0]), quantise([0, 1]))).toBeCloseTo(0);
  });

  it("stores the vector and logs a would-be hit, but still asks the model", async () => {
    const t = setup();
    withAi(t, { [A]: vec(0), [B]: vec(0, 0.05) });
    await t.run({ question: A, ...sec });
    await sleep(80);
    expect(t.rows("SELECT emb FROM answers")[0].emb).toBeTruthy();
    const second = await t.run({ question: B, ...sec });
    await sleep(80);
    expect(second.fromCache).toBeUndefined(); // log-only: never served
    expect(t.st.calls).toBe(2);
    expect(t.rows("SELECT question, matched, entities, would_hit, similarity FROM semantic_log")).toMatchObject([{ matched: A, entities: 1, would_hit: 1 }]);
  });

  it("the entity guard blocks a close vector with another crop", async () => {
    const t = setup();
    const J = "Koliko je jabuka osjetljiva na mraz?";
    const K = "Koliko je kruška osjetljiva na mraz?";
    withAi(t, { [J]: vec(0), [K]: vec(0, 0.02) });
    await t.run({ question: J, ...sec });
    await sleep(80);
    await t.run({ question: K, ...sec });
    await sleep(80);
    expect(t.rows("SELECT entities, would_hit FROM semantic_log")).toMatchObject([{ entities: 0, would_hit: 0 }]);
  });

  it("far questions are not logged, and no AI binding means no vector and no log", async () => {
    const t = setup();
    withAi(t, { [A]: vec(0), [B]: vec(7) });
    await t.run({ question: A, ...sec });
    await sleep(80);
    await t.run({ question: B, ...sec });
    await sleep(80);
    expect(t.rows("SELECT id FROM semantic_log")).toHaveLength(0);
    const u = setup();
    await u.run();
    await sleep(80);
    expect(u.rows("SELECT emb FROM answers")[0].emb).toBeNull();
  });
});

describe("takeQuota under concurrency", () => {
  const T0 = Date.UTC(2026, 10, 9, 12);
  it("ten simultaneous asks with a cap of 3 let exactly 3 through", async () => {
    const c = memoryCounter(() => T0);
    const cfg = { perIpPerHour: 3, dailyCap: 1000, perMinute: 100 };
    const r = await Promise.all(Array.from({ length: 10 }, () => takeQuota(c, "same", T0, cfg)));
    expect(r.filter((x) => x === "ok")).toHaveLength(3);
    const day = await Promise.all(Array.from({ length: 6 }, (_, i) => takeQuota(c, `v${i}`, T0, { perIpPerHour: 9, dailyCap: 4, perMinute: 100 })));
    expect(day.filter((x) => x === "ok").length).toBeLessThanOrEqual(4);
  });
});
