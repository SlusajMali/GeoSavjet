// GEO answer archive on Cloudflare D1 (binding GEO_DB): the exact L2 cache behind the Cache API, and a lock so that only
// one request calls the model for a key across isolates and data centres. Every function swallows D1 errors and answers
// "no archive", so a D1 outage costs speed, never the site, and never lifts a quota (counters live in limits.ts).
// Stored: the masked question, section, the finished answer. Never an IP, a visitor hash or the page context.
import { normalise, riskyQuestion } from "../guard";
import type { Final } from "./handler";
import type { D1Like } from "./limits";

export const ANSWER_TTL_DAYS = 30;
/**
 * a lock older than this belongs to a request that died. It must stay above the longest honest model call: two models, 10 s
 * to the first token each (provider.ts FIRST_TOKEN_MS) plus about 15 s of streaming, and above WAIT_MAX_MS.
 */
export const LOCK_STALE_MS = 45_000;
/** how long a second request waits for the lock holder's answer (the model's first token alone takes about 11 s) */
export const WAIT_MAX_MS = 40_000;
/** answers of an older source version stay reachable for rollbacks and parallel deploys for this long before purge removes them */
export const OLD_VERSION_KEEP_DAYS = 2;

export interface StoredAnswer {
  sourceVersion: string;
  section: string;
  /** the masked question, as the visitor typed it */
  question: string;
  final: Final;
  /** int8 unit vector of the question for the semantic cache, when the AI binding gave one */
  emb?: Int8Array | null;
}

export interface AnswerStore {
  get(key: string): Promise<Final | null>;
  put(key: string, a: StoredAnswer): Promise<void>;
  /** true: this request may call the model (no other request holds the key). D1 trouble also counts as true. */
  claim(key: string): Promise<boolean>;
  release(key: string): Promise<void>;
  /** poll for the answer of the request that holds the lock; null when it never came (lock gone, or `max` ms passed) */
  wait(key: string, interval?: number, max?: number): Promise<Final | null>;
  /** delete expired answers, stale locks and answers of older source versions */
  purge(sourceVersion: string): Promise<void>;
}

const sec = (ms: number) => Math.floor(ms / 1000);

export function answerStore(db: D1Like, now: () => number = Date.now): AnswerStore {
  const quiet = async <T>(fallback: T, fn: () => Promise<T>): Promise<T> => { try { return await fn(); } catch { return fallback; } };
  const get = (key: string) =>
    quiet<Final | null>(null, async () => {
      const r = await db.prepare("SELECT answer_json FROM answers WHERE key = ? AND expires > ?").bind(key, sec(now())).first<{ answer_json: string }>();
      return r ? (JSON.parse(r.answer_json) as Final) : null;
    });
  return {
    get,
    put: (key, a) =>
      quiet(undefined, async () => {
        const t = sec(now());
        await db
          .prepare("INSERT OR REPLACE INTO answers (key, source_version, section, question, answer_json, emb, created, expires) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
          .bind(key, a.sourceVersion, a.section, a.question, JSON.stringify({ ...a.final, fromCache: undefined }), a.emb ? packEmb(a.emb) : null, t, t + ANSWER_TTL_DAYS * 86_400)
          .run();
      }),
    claim: (key) =>
      quiet(true, async () => {
        await db.prepare("DELETE FROM locks WHERE key = ? AND started < ?").bind(key, now() - LOCK_STALE_MS).run();
        return (await db.prepare("INSERT OR IGNORE INTO locks (key, started) VALUES (?, ?)").bind(key, now()).run()).meta.changes === 1;
      }),
    release: (key) => quiet(undefined, async () => { await db.prepare("DELETE FROM locks WHERE key = ?").bind(key).run(); }),
    async wait(key, interval = 400, max = WAIT_MAX_MS) {
      for (let waited = 0; waited <= max; waited += interval) {
        const hit = await get(key);
        if (hit) return hit;
        const lock = await quiet<unknown>(null, () => db.prepare("SELECT 1 AS x FROM locks WHERE key = ? AND started >= ?").bind(key, now() - LOCK_STALE_MS).first());
        if (!lock) return null; // the winner finished without an answer worth keeping (error, limit): ask the model yourself
        await new Promise((r) => setTimeout(r, interval));
      }
      return null;
    },
    purge: (sourceVersion) =>
      quiet(undefined, async () => {
        const t = sec(now());
        await db.prepare("DELETE FROM answers WHERE expires <= ? OR (source_version <> ? AND created <= ?)").bind(t, sourceVersion, t - OLD_VERSION_KEEP_DAYS * 86_400).run();
        await db.prepare("DELETE FROM locks WHERE started < ?").bind(now() - LOCK_STALE_MS).run();
        await db.prepare("DELETE FROM counters WHERE expires <= ?").bind(t).run();
        await db.prepare("DELETE FROM semantic_log WHERE at < ?").bind(t - ANSWER_TTL_DAYS * 86_400).run();
      }),
  };
}

// ---- semantic cache, LOG-ONLY ----------------------------------------------------------------------------------------
// Nothing here changes an answer. A question that misses the exact cache is compared with the archived questions of the same
// section and source version; the closest one goes to `semantic_log` with its similarity and whether the entity guard would
// have allowed serving it. The owner reads that table, runs scripts/geo-semantic-threshold.ts, and only then is serving switched on.

/** provisional: semantic.eval.test.ts (20 hand-made pairs, local bge-m3) suggests 0.90; 0.92 keeps a margin. Check the semantic_log table first. */
export const SEMANTIC_THRESHOLD = 0.92;
/** closer matches than this are logged, so the table shows the whole near-miss zone */
export const SEMANTIC_LOG_FLOOR = 0.8;
const SCAN_LIMIT = 2000;

export const packEmb = (v: Int8Array): string => btoa(String.fromCharCode(...new Uint8Array(v.buffer, v.byteOffset, v.byteLength)));
export const unpackEmb = (s: string): Int8Array => new Int8Array(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer);
/** unit float vector -> int8 (128 values is 128 bytes in D1) */
export const quantise = (v: ArrayLike<number>): Int8Array => Int8Array.from(Array.from(v, (x) => Math.round(Math.max(-1, Math.min(1, x)) * 127)));

export function cosine(a: Int8Array, b: Int8Array): number {
  let d = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length && i < b.length; i++) { d += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return na && nb ? d / Math.sqrt(na * nb) : 0;
}

/** crops (7 profiles + common others) and the municipalities of Montenegro, as stems of normalised words; declined forms share a stem */
const ENTITY_STEMS = [
  "jabuk", "jabuc", "krusk", "sljiv", "dunj", "breskv", "masli", "vinov", "loz", "vinograd", "smokv", "orah", "tresnj", "visnj", "kajsij",
  "malin", "borovnic", "kupin", "paradajz", "krompir", "psenic", "kukuruz", "duvan", "agrum", "limun", "narand", "mandarin",
  "podgoric", "niksic", "bijelo", "pljevlj", "bar", "herceg", "beran", "budv", "kotor", "tivat", "ulcinj", "cetinj", "danilovgr", "kolasin",
  "mojkovac", "plav", "gusinj", "rozaj", "andrijevic", "petnjic", "zabljak", "savnik", "pluzin", "tuzi", "zeta", "sipovo",
];

/** the numbers and the crop / place names of a question, canonical and sorted: "5 m jabuka" and "50 m jabuka" differ, "jabuka" and "kruška" differ */
export function entitiesOf(question: string): string {
  const out = new Set<string>();
  for (const t of normalise(question).replace(/[^a-z0-9.,]+/g, " ").split(" ")) {
    if (!t) continue;
    if (/^\d/.test(t)) { out.add(t.replace(/[.,]+$/, "").replace(",", ".")); continue; }
    const stem = ENTITY_STEMS.find((e) => (e.length <= 3 ? t === e : t.startsWith(e)));
    if (stem) out.add(stem === "jabuc" ? "jabuk" : stem);
  }
  return [...out].sort().join(",");
}

export interface SemanticCandidate { question: string; similarity: number; entities: boolean; wouldHit: boolean }

/** the closest archived question and whether it could be served; null when nothing is stored yet */
export async function nearestAnswer(
  db: D1Like, a: { section: string; sourceVersion: string; question: string; emb: Int8Array; now: number },
): Promise<SemanticCandidate | null> {
  const rows = (
    await db
      .prepare("SELECT question, emb FROM answers WHERE section = ? AND source_version = ? AND expires > ? AND emb IS NOT NULL LIMIT ?")
      .bind(a.section, a.sourceVersion, sec(a.now), SCAN_LIMIT)
      .all<{ question: string; emb: string }>()
  ).results;
  let best: SemanticCandidate | null = null;
  for (const r of rows) {
    const similarity = cosine(a.emb, unpackEmb(r.emb));
    if (best && similarity <= best.similarity) continue;
    const entities = entitiesOf(r.question) === entitiesOf(a.question) && riskyQuestion(r.question) === riskyQuestion(a.question);
    best = { question: r.question, similarity, entities, wouldHit: entities && similarity >= SEMANTIC_THRESHOLD };
  }
  return best;
}

/** compare and log; never throws, never serves */
export async function logSemantic(
  db: D1Like, a: { section: string; sourceVersion: string; question: string; emb: Int8Array; now: number },
): Promise<void> {
  try {
    const c = await nearestAnswer(db, a);
    if (!c || c.similarity < SEMANTIC_LOG_FLOOR) return;
    await db
      .prepare("INSERT INTO semantic_log (at, section, question, matched, similarity, entities, would_hit) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .bind(sec(a.now), a.section, a.question, c.question, Math.round(c.similarity * 1000) / 1000, c.entities ? 1 : 0, c.wouldHit ? 1 : 0)
      .run();
  } catch { /* log-only: a failure here is invisible to the visitor */ }
}
