import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { d1Shim } from "./__fixtures__/d1-shim";
import { answerStore } from "./answers";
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
    await sleep(20);
    expect(t.rows("SELECT key FROM answers")).toHaveLength(1);
    expect(t.rows("SELECT key FROM locks")).toHaveLength(0);
    const again = await t.run({ question: "maslina, koliko je osjetljiva na mraz", section: "poljoprivreda" });
    expect(again).toMatchObject({ kind: "answer", fromCache: true, answer: "Maslina je osjetljiva na mraz [1]." });
    expect(t.st.calls).toBe(1);
  });

  it("stores only the masked question: no email, no IP, no visitor hash", async () => {
    const t = setup();
    await t.run({ question: "Maslina i mraz, javite na marko@example.com?", section: "poljoprivreda" });
    await sleep(20);
    const dump = JSON.stringify(t.rows("SELECT * FROM answers"));
    expect(dump).not.toContain("marko@example.com");
    expect(dump).not.toContain("1.2.3.4");
  });

  it("never stores fixed lines or failures, and releases the lock after a failure", async () => {
    const t = setup();
    t.st.status = 500;
    expect(await t.run()).toMatchObject({ kind: "down" });
    await sleep(20);
    expect(t.rows("SELECT key FROM answers")).toHaveLength(0);
    expect(t.rows("SELECT key FROM locks")).toHaveLength(0);
    t.st.status = 200;
    expect(await t.run()).toMatchObject({ kind: "answer" });
  });

  it("another isolate holds the lock: wait for its answer, no model call", async () => {
    const t = setup();
    const first = await t.run(); // fills the archive, learn the key
    await sleep(20);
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
    await sleep(20);
    const row = t.rows("SELECT key FROM answers")[0];
    t.db.raw.exec("DELETE FROM answers");
    t.db.raw.prepare("INSERT INTO locks (key, started) VALUES (?, ?)").run(row.key as string, t.st.now);
    setTimeout(() => t.db.raw.exec("DELETE FROM locks"), 100);
    const calls = t.st.calls;
    expect(await t.run()).toMatchObject({ kind: "answer" });
    expect(t.st.calls).toBe(calls + 1);
  });

  it("a stale lock (older than 20 s) is ignored", async () => {
    const t = setup();
    expect(await answerStore(t.db, () => t.st.now).claim("k")).toBe(true);
    expect(await answerStore(t.db, () => t.st.now).claim("k")).toBe(false);
    expect(await answerStore(t.db, () => t.st.now + 21_000).claim("k")).toBe(true);
  });

  it("a new source version or the 30-day TTL makes an archived answer unreachable", async () => {
    const t = setup();
    await t.run();
    await sleep(20);
    t.st.built = "b2";
    await t.run();
    expect(t.st.calls).toBe(2);
    await sleep(20);
    t.st.now += 31 * 86_400_000;
    await t.run();
    expect(t.st.calls).toBe(3);
  });

  it("purge removes expired and old-version rows", async () => {
    const t = setup();
    await t.run();
    await sleep(20);
    t.st.built = "b2";
    await t.run();
    await sleep(20);
    expect(t.rows("SELECT key FROM answers")).toHaveLength(2);
    await answerStore(t.db, () => t.st.now).purge((t.rows("SELECT source_version FROM answers ORDER BY created DESC, rowid DESC")[0].source_version) as string);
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
    await sleep(20);
    expect(t.rows("SELECT key FROM answers")).toHaveLength(0);
    expect(await t.run()).toMatchObject({ kind: "answer" });
  });
});
