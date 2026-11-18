// GEO answer archive on Cloudflare D1 (binding GEO_DB): the exact L2 cache behind the Cache API, and a lock so that only
// one request calls the model for a key across isolates and data centres. Every function swallows D1 errors and answers
// "no archive", so a D1 outage costs speed, never the site, and never lifts a quota (counters live in limits.ts).
// Stored: the masked question, section, the finished answer. Never an IP, a visitor hash or the page context.
import type { Final } from "./handler";
import type { D1Like } from "./limits";

export const ANSWER_TTL_DAYS = 30;
/** a lock older than this belongs to a request that died */
export const LOCK_STALE_MS = 20_000;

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
          .bind(key, a.sourceVersion, a.section, a.question, JSON.stringify({ ...a.final, fromCache: undefined }), a.emb ? new Uint8Array(a.emb.buffer, a.emb.byteOffset, a.emb.byteLength) : null, t, t + ANSWER_TTL_DAYS * 86_400)
          .run();
      }),
    claim: (key) =>
      quiet(true, async () => {
        await db.prepare("DELETE FROM locks WHERE key = ? AND started < ?").bind(key, now() - LOCK_STALE_MS).run();
        return (await db.prepare("INSERT OR IGNORE INTO locks (key, started) VALUES (?, ?)").bind(key, now()).run()).meta.changes === 1;
      }),
    release: (key) => quiet(undefined, async () => { await db.prepare("DELETE FROM locks WHERE key = ?").bind(key).run(); }),
    async wait(key, interval = 400, max = 8000) {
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
        await db.prepare("DELETE FROM answers WHERE expires <= ? OR source_version <> ?").bind(t, sourceVersion).run();
        await db.prepare("DELETE FROM locks WHERE started < ?").bind(now() - LOCK_STALE_MS).run();
        await db.prepare("DELETE FROM counters WHERE expires <= ?").bind(t).run();
        await db.prepare("DELETE FROM semantic_log WHERE at < ?").bind(t - ANSWER_TTL_DAYS * 86_400).run();
      }),
  };
}
