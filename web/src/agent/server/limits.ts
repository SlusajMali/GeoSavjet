// Quota guards for GEO, so one visitor (or a bot) cannot spend the free Gemini quota of everyone else.
//   per visitor: GEO_PER_IP_PER_HOUR questions per clock hour (default 20), plus a short burst brake of 6 per minute
//   whole site:  GEO_DAILY_CAP model calls per UTC day (default 300), then the panel says "dnevni limit"
// Counters live in a D1 database when one is bound as GEO_DB (atomic, shared by every location; schema in
// functions/geo/schema.sql), else in a KV namespace when one is bound as GEO_KV (shared by every Cloudflare location; KV is eventually
// consistent, so a burst can overshoot by a few). Without KV they fall back to the Workers Cache API (per data centre)
// and, outside Cloudflare, to memory (per isolate). Visitor keys are a hash of IP + day, never the IP itself.

export interface KVLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void>;
}

/** the part of Cloudflare D1 that GEO uses */
export interface D1Like {
  prepare(sql: string): {
    bind(...values: unknown[]): {
      first<T>(): Promise<T | null>;
      all<T>(): Promise<{ results: T[] }>;
      run(): Promise<{ meta: { changes: number } }>;
    };
  };
}

export interface Counter {
  readonly kind: "d1" | "kv" | "cache" | "memory";
  get(key: string): Promise<number>;
  /** add one and return the new value; the key expires after `ttl` seconds */
  add(key: string, ttl: number): Promise<number>;
}

export function d1Counter(db: D1Like, now: () => number = Date.now): Counter {
  return {
    kind: "d1",
    async get(key) {
      const r = await db.prepare("SELECT n FROM counters WHERE key = ? AND expires > ?").bind(key, Math.floor(now() / 1000)).first<{ n: number }>();
      return r?.n ?? 0;
    },
    async add(key, ttl) {
      const t = Math.floor(now() / 1000);
      // one atomic statement: an expired row restarts at 1, a live one counts up
      const r = await db
        .prepare(
          "INSERT INTO counters (key, n, expires) VALUES (?1, 1, ?2) ON CONFLICT(key) DO UPDATE SET " +
            "n = CASE WHEN expires <= ?3 THEN 1 ELSE n + 1 END, expires = CASE WHEN expires <= ?3 THEN ?2 ELSE expires END RETURNING n",
        )
        .bind(key, t + ttl, t)
        .first<{ n: number }>();
      return r?.n ?? 1;
    },
  };
}

export function kvCounter(kv: KVLike): Counter {
  return {
    kind: "kv",
    async get(key) { return Number((await kv.get(key)) ?? 0) || 0; },
    async add(key, ttl) {
      const n = (Number((await kv.get(key)) ?? 0) || 0) + 1;
      await kv.put(key, String(n), { expirationTtl: Math.max(60, ttl) }); // KV minimum TTL is 60 s
      return n;
    },
  };
}

export function cacheCounter(cache: Cache): Counter {
  const req = (key: string) => new Request(`https://geo-limits.invalid/${encodeURIComponent(key)}`);
  const get = async (key: string) => {
    const r = await cache.match(req(key)).catch(() => undefined);
    return r ? Number(await r.text()) || 0 : 0;
  };
  return {
    kind: "cache",
    get,
    async add(key, ttl) {
      const n = (await get(key)) + 1;
      await cache.put(req(key), new Response(String(n), { headers: { "cache-control": `max-age=${ttl}` } })).catch(() => undefined);
      return n;
    },
  };
}

export function memoryCounter(now: () => number = Date.now): Counter {
  const m = new Map<string, { n: number; until: number }>();
  const live = (key: string) => {
    const e = m.get(key);
    if (e && e.until > now()) return e;
    m.delete(key);
    return null;
  };
  return {
    kind: "memory",
    async get(key) { return live(key)?.n ?? 0; },
    async add(key, ttl) {
      const e = live(key) ?? { n: 0, until: now() + ttl * 1000 };
      e.n += 1;
      m.set(key, e);
      if (m.size > 20_000) for (const k of m.keys()) live(k);
      return e.n;
    },
  };
}

// ---- burst brake (memory, per isolate) ----------------------------------------------------------------------------
const burst = new Map<string, number[]>();

export function burstLimited(id: string, now: number, perMin = 6): boolean {
  const list = (burst.get(id) ?? []).filter((t) => t > now - 60_000);
  if (list.length >= perMin) { burst.set(id, list); return true; }
  list.push(now);
  burst.set(id, list);
  if (burst.size > 5000) for (const [k, v] of burst) if (!v.some((t) => t > now - 60_000)) burst.delete(k);
  return false;
}

export function resetBurst(): void {
  burst.clear();
}

export type LimitResult = "ok" | "limit" | "daily";

export interface LimitConfig {
  perIpPerHour: number;
  dailyCap: number;
  perMinute: number;
}

export function limitConfig(env: { GEO_PER_IP_PER_HOUR?: string; GEO_DAILY_CAP?: string; GEO_PER_IP_PER_MIN?: string }): LimitConfig {
  const num = (v: string | undefined, d: number) => (v !== undefined && v !== "" && Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : d);
  return { perIpPerHour: num(env.GEO_PER_IP_PER_HOUR, 20), dailyCap: num(env.GEO_DAILY_CAP, 300), perMinute: num(env.GEO_PER_IP_PER_MIN, 6) };
}

const utcDay = (now: number) => new Date(now).toISOString().slice(0, 10);

/**
 * Check, then count one model call. Order: site-wide day cap first (the friendlier, clearer message), then the visitor.
 * `visitor` should already be a keyed hash (HMAC with GEO_IP_SALT), or null when no secret is set. A shared counter that fails (storage hiccup, KV write limit) does not mean
 * "unlimited": the same check runs once more on this isolate's memory counter (security review 2026-11-11).
 */
let fallback: Counter | null = null;
export async function takeQuota(counter: Counter, visitor: string | null, now: number, cfg: LimitConfig, retry = true): Promise<LimitResult> {
  const day = utcDay(now);
  const hour = Math.floor(now / 3_600_000);
  const dayKey = `day:${day}`;
  const ipKey = `ip:${visitor}:${hour}`;
  try {
    if ((await counter.get(dayKey)) >= cfg.dailyCap) return "daily";
    if (visitor !== null && burstLimited(visitor, now, cfg.perMinute)) return "limit";
    // the reads above are only a cheap early answer; the real check is the number add() returns, so two requests that
    // arrive together cannot both pass the last free slot (read-then-add race, review 2026-11-18)
    // no visitor id (no GEO_IP_SALT): only the site-wide day cap applies, nothing is kept per visitor
    if (visitor !== null && (await counter.add(ipKey, 3700)) > cfg.perIpPerHour) return "limit";
    if ((await counter.add(dayKey, 90_000)) > cfg.dailyCap) return "daily";
  } catch {
    // a counter that cannot be read must not take GEO down, nor lift the caps: count in memory instead
    if (retry) return takeQuota((fallback ??= memoryCounter()), visitor, now, cfg, false);
  }
  return "ok";
}
