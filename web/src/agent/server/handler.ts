// GEO Savjetnik server for Cloudflare Pages Functions (web/functions/geo/[[path]].ts calls handleGeo).
//   GET  /geo/health  -> { ok, key, retrieval, region }            (cheap, loads nothing)
//   POST /geo/ask     -> SSE stream (Accept: text/event-stream or {stream:true}) or one JSON answer
// Chain: method and origin -> keyword router (fixed off-topic line, no model) -> EEA/UK/CH check -> rate limit -> key
// -> cache -> retrieval on the static index -> Gemini (streamed) -> fixed lines for VAN_TEME / NEMA_PODATKA, cited sources,
// number check. The key is read from the GEMINI_API_KEY secret only; nothing here is sent to the browser except answers.
import { MAX_QUESTION, NO_DATA, OFF_TOPIC, maskPersonal, normalise, onTopicKeyword, route } from "../guard";
import { DEFAULT_MODEL, GeminiError, streamGemini } from "./gemini";
import {
  SENTINEL_NONE, SENTINEL_OFF, SYSTEM_PROMPT, buildUserMessage, citedNumbers, groupSources, unsupportedNumbers,
  type Source, type Turn,
} from "./prompt";
import { cacheCounter, kvCounter, limitConfig, memoryCounter, takeQuota, type Counter, type KVLike } from "./limits";
import { GeoIndex } from "./retrieval";

export interface Env {
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  /** "1" when the project pays for Gemini: lifts the EEA/UK/CH block (free tier terms) */
  GEO_ALLOW_EEA?: string;
  /** quotas, see limits.ts (defaults 20 per visitor per hour, 300 model calls per UTC day, 6 per visitor per minute) */
  GEO_PER_IP_PER_HOUR?: string;
  GEO_DAILY_CAP?: string;
  GEO_PER_IP_PER_MIN?: string;
  /** optional KV namespace for the quota counters (shared across Cloudflare locations) */
  GEO_KV?: KVLike;
  ASSETS?: { fetch(input: Request | string | URL): Promise<Response> };
  /** optional Workers AI binding: query embeddings with @cf/baai/bge-m3 for the dense channel */
  AI?: { run(model: string, input: unknown): Promise<unknown> };
}

export interface Ctx {
  waitUntil?(p: Promise<unknown>): void;
}

/** Everything the handler touches outside itself, so tests can replace it. */
export interface Deps {
  fetch: typeof fetch;
  now: () => number;
  loadIndex: (request: Request, env: Env) => Promise<GeoIndex>;
  cache: Cache | null;
  /** quota counter; default: GEO_KV when bound, else the Cache API, else memory */
  counter?: Counter;
}

export type Kind = "answer" | "offtopic" | "nodata" | "nokey" | "limit" | "daily" | "busy" | "down" | "region" | "bad";

export const MESSAGES: Record<Exclude<Kind, "answer" | "offtopic" | "nodata">, string> = {
  nokey: "GEO još nije uključen na ovom sajtu: ključ nije podešen na serveru.",
  limit: "Postavili ste mnogo pitanja u kratkom roku. Pokušajte ponovo za sat vremena.",
  daily: "GEO je za danas iskoristio dnevni limit, pokušajte sutra.",
  busy: "GEO je trenutno zatrpan pitanjima. Pokušajte ponovo za minut.",
  down: "GEO trenutno ne može da odgovori. Pokušajte ponovo malo kasnije.",
  region:
    "GEO nije dostupan iz vaše zemlje. Besplatni nivo jezičkog modela koji koristimo ne smije se nuditi posjetiocima iz Evropske unije, EEA, Velike Britanije i Švicarske.",
  bad: "Pitanje nije stiglo kako treba. Pokušajte ponovo.",
};

/** EU 27 + Iceland, Liechtenstein, Norway + UK + Switzerland (Gemini API terms: only paid services may serve them) */
const EEA = new Set("AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS LI NO GB CH".split(" "));
const SECTIONS = new Set(["poljoprivreda", "poslovna", "solarni", "voda", "ekoloska", "opste"]);
const CACHE_VERSION = "geo-v1";

let memory: Counter | null = null;
const counterFor = (env: Env, deps: Deps): Counter =>
  deps.counter ?? (env.GEO_KV ? kvCounter(env.GEO_KV) : deps.cache ? cacheCounter(deps.cache) : (memory ??= memoryCounter()));

// ---- index loading (once per isolate) --------------------------------------------------------------------------
let indexPromise: Promise<GeoIndex> | null = null;

export async function loadIndexFromAssets(request: Request, env: Env): Promise<GeoIndex> {
  if (!indexPromise) {
    indexPromise = (async () => {
      const get = async (path: string) => {
        const u = new URL(path, request.url);
        const r = env.ASSETS ? await env.ASSETS.fetch(u) : await fetch(u);
        if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
        return r.arrayBuffer();
      };
      const index = await get("/geo/index.bin");
      const vectors = env.AI ? await get("/geo/vectors.bin").catch(() => null) : null;
      return new GeoIndex(index, vectors);
    })();
    indexPromise.catch(() => { indexPromise = null; });
  }
  return indexPromise;
}

/** Gemini's own 429: the free daily quota is gone ("daily") or only the per-minute rate ("busy") */
function upstreamKind(e: unknown): Kind {
  if (!(e instanceof GeminiError)) return "down";
  if (e.kind !== "limit") return e.kind;
  return /per[_ ]?day|PerDay|daily/i.test(e.message) ? "daily" : "busy";
}

export const defaultDeps = (): Deps => ({
  fetch: (...a) => fetch(...a),
  now: () => Date.now(),
  loadIndex: loadIndexFromAssets,
  cache: typeof caches !== "undefined" ? (caches as unknown as { default?: Cache }).default ?? null : null,
});

// ---- helpers -------------------------------------------------------------------------------------------------------
interface AskBody {
  question?: unknown;
  section?: unknown;
  context?: unknown;
  history?: unknown;
  stream?: unknown;
}

export interface Final {
  kind: Kind;
  answer: string;
  sources: Source[];
  note?: string;
}

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers } });

function fixed(kind: Kind): Final {
  if (kind === "offtopic") return { kind, answer: OFF_TOPIC, sources: [] };
  if (kind === "nodata") return { kind, answer: NO_DATA, sources: [] };
  return { kind, answer: MESSAGES[kind as keyof typeof MESSAGES] ?? MESSAGES.down, sources: [] };
}

function cleanHistory(h: unknown): Turn[] {
  if (!Array.isArray(h)) return [];
  return h
    .filter((t): t is Turn => !!t && typeof t === "object" && ((t as Turn).role === "user" || (t as Turn).role === "geo") && typeof (t as Turn).text === "string")
    .slice(-4)
    .map((t) => ({ role: t.role, text: maskPersonal(t.text).slice(0, 600) }));
}

function cleanContext(c: unknown): Record<string, unknown> | undefined {
  if (!c || typeof c !== "object" || Array.isArray(c)) return undefined;
  const s = JSON.stringify(c);
  if (s.length > 3000) return undefined;
  return JSON.parse(maskPersonal(s)) as Record<string, unknown>;
}

async function sha(text: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function embedQuery(env: Env, text: string, dims: number): Promise<number[] | null> {
  if (!env.AI) return null;
  try {
    const out = await Promise.race([
      env.AI.run("@cf/baai/bge-m3", { text: [text] }),
      new Promise<null>((r) => setTimeout(() => r(null), 2500)),
    ]);
    // Workers AI returns { shape, data: [[...]] }; be lenient about the exact wrapper
    const find = (x: unknown): number[] | null => {
      if (Array.isArray(x)) {
        if (x.length === dims && typeof x[0] === "number") return x as number[];
        for (const y of x) { const f = find(y); if (f) return f; }
      } else if (x && typeof x === "object") {
        for (const y of Object.values(x)) { const f = find(y); if (f) return f; }
      }
      return null;
    };
    return find(out);
  } catch {
    return null;
  }
}

// ---- the handler ---------------------------------------------------------------------------------------------------
export async function handleGeo(request: Request, env: Env, ctx: Ctx = {}, deps: Deps = defaultDeps()): Promise<Response> {
  const url = new URL(request.url);
  const origin = request.headers.get("origin");
  const sameOrigin = !origin || origin === url.origin;
  const cors: Record<string, string> = origin && sameOrigin ? { "access-control-allow-origin": origin, vary: "Origin" } : { vary: "Origin" };
  if (!sameOrigin) return json(403, { error: "origin not allowed" });
  if (request.method === "OPTIONS")
    return new Response(null, { status: 204, headers: { ...cors, "access-control-allow-methods": "GET, POST", "access-control-allow-headers": "content-type", "access-control-max-age": "86400" } });

  const path = url.pathname.replace(/\/+$/, "");
  const country = ((request as unknown as { cf?: { country?: string } }).cf?.country ?? request.headers.get("cf-ipcountry") ?? "").toUpperCase();
  const blocked = env.GEO_ALLOW_EEA !== "1" && EEA.has(country);

  if (path.endsWith("/health")) {
    if (request.method !== "GET") return json(405, { error: "GET only" }, cors);
    const key = !!env.GEMINI_API_KEY;
    let daily = false;
    try {
      daily = (await counterFor(env, deps).get(`day:${new Date(deps.now()).toISOString().slice(0, 10)}`)) >= limitConfig(env).dailyCap;
    } catch { /* unknown: assume not */ }
    return json(200, { ok: true, key, model_service: key && !blocked && !daily, region: !blocked, daily, retrieval: env.AI ? "hybrid" : "bm25" }, cors);
  }
  if (!path.endsWith("/ask")) return json(404, { error: "unknown endpoint" }, cors);
  if (request.method !== "POST") return json(405, { error: "POST only" }, cors);

  let body: AskBody;
  try {
    const raw = await request.text();
    if (raw.length > 12_000) return json(413, fixed("bad"), cors);
    body = JSON.parse(raw) as AskBody;
  } catch {
    return json(400, fixed("bad"), cors);
  }
  if (typeof body.question !== "string" || !body.question.trim()) return json(400, fixed("bad"), cors);
  const question = maskPersonal(body.question.trim()).slice(0, MAX_QUESTION);
  const section = typeof body.section === "string" && SECTIONS.has(body.section) ? body.section : "opste";
  const context = cleanContext(body.context);
  const history = cleanHistory(body.history);
  const wantStream = body.stream === true || (request.headers.get("accept") ?? "").includes("text/event-stream");

  const reply = (f: Final, status = 200) => {
    const payload = { answer: f.answer, sources: f.sources, refused: f.kind !== "answer", kind: f.kind, ...(f.note ? { note: f.note } : {}) };
    if (!wantStream) return json(status, payload, cors);
    return sse([{ type: "done", ...payload }], cors);
  };

  // 1. fixed line for anything clearly outside GEO's scope: no model, no quota, same text every time
  if (route(question) === "offtopic") return reply(fixed("offtopic"));
  // 2. free-tier terms: no EEA / UK / CH visitors
  if (blocked) return reply(fixed("region"), 451);
  // 3. no key: say so, the panel shows it calmly
  const key = env.GEMINI_API_KEY;
  if (!key) return reply(fixed("nokey"), 503);

  // 5. cache (first question of a conversation only; follow-ups depend on the history)
  const cacheKey = !history.length && deps.cache
    ? new Request(`https://geo-cache.invalid/${CACHE_VERSION}/${await sha(`${section}|${JSON.stringify(context ?? {})}|${normalise(question)}`)}`)
    : null;
  if (cacheKey) {
    const hit = await deps.cache!.match(cacheKey).catch(() => undefined);
    if (hit) return reply((await hit.json()) as Final);
  }

  // 6. retrieval
  let index: GeoIndex;
  try {
    index = await deps.loadIndex(request, env);
  } catch {
    return reply(fixed("down"), 503);
  }
  const lastUser = [...history].reverse().find((t) => t.role === "user")?.text;
  const searchText = lastUser && question.length < 60 ? `${lastUser} ${question}` : question; // short follow-ups ("a za šljivu?")
  const qvec = index.hasVectors ? await embedQuery(env, searchText, index.queryDims) : null;
  const found = index.search(searchText, { k: 4, queryVector: qvec });
  const topical = onTopicKeyword(searchText) || !!context;
  if (!found.hits.length) return reply(fixed(topical ? "nodata" : "offtopic"));
  if (!found.evidence && !topical) return reply(fixed("offtopic"));

  // 7. quotas, counted only for questions that will really reach the model
  const ip = request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "anon";
  const now = deps.now();
  const visitor = (await sha(`${ip}|${new Date(now).toISOString().slice(0, 10)}`)).slice(0, 20);
  const quota = await takeQuota(counterFor(env, deps), visitor, now, limitConfig(env));
  if (quota !== "ok") return reply(fixed(quota), 429);

  const { sources, blocks } = groupSources(found.hits);
  const user = buildUserMessage({ question, section, context, history, blocks });
  const evidenceText = blocks.join("\n") + "\n" + JSON.stringify(context ?? {});
  const model = env.GEMINI_MODEL || DEFAULT_MODEL;

  const finish = (text: string): Final => {
    const t = text.trim();
    if (!t || t.startsWith(SENTINEL_NONE)) return fixed("nodata");
    if (t.startsWith(SENTINEL_OFF) || t.includes(SENTINEL_OFF)) return fixed("offtopic");
    const cited = citedNumbers(t).filter((n) => n >= 1 && n <= sources.length);
    const used = cited.length ? cited.map((n) => sources[n - 1]) : sources;
    const odd = unsupportedNumbers(t, evidenceText);
    return { kind: "answer", answer: t, sources: used, ...(odd.length ? { note: "Provjerite brojeve u izvoru: neki broj iz odgovora ne piše doslovno u izvodima." } : {}) };
  };
  const remember = (f: Final) => {
    if (cacheKey && f.kind === "answer") {
      const p = deps.cache!.put(cacheKey, new Response(JSON.stringify(f), { headers: { "content-type": "application/json", "cache-control": "public, max-age=86400" } })).catch(() => undefined);
      ctx.waitUntil ? ctx.waitUntil(p) : void p;
    }
  };

  const gen = streamGemini({ key, model, system: SYSTEM_PROMPT, user, fetch: deps.fetch });

  if (!wantStream) {
    let text = "";
    try {
      for await (const c of gen) {
        if (c.blocked) return reply(fixed("offtopic"));
        text += c.text;
      }
    } catch (e) {
      const kind = upstreamKind(e);
      return reply(fixed(kind), kind === "daily" || kind === "busy" ? 429 : 503);
    }
    const f = finish(text);
    remember(f);
    return reply(f);
  }

  // streaming: hold back the first characters until we know it is not a sentinel, then pass text through as it comes
  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (o: unknown) => controller.enqueue(enc.encode(`data: ${JSON.stringify(o)}\n\n`));
      let text = "";
      let flushed = 0;
      const sentinelPossible = () => {
        const t = text.trimStart();
        return SENTINEL_OFF.startsWith(t.slice(0, SENTINEL_OFF.length)) || SENTINEL_NONE.startsWith(t.slice(0, SENTINEL_NONE.length));
      };
      try {
        for await (const c of gen) {
          if (c.blocked) { text = SENTINEL_OFF; break; }
          text += c.text;
          const t = text.trimStart();
          if (t.startsWith(SENTINEL_OFF) || t.startsWith(SENTINEL_NONE)) break;
          if (flushed === 0 && t.length < SENTINEL_NONE.length && sentinelPossible()) continue;
          const lead = text.length - t.length;
          const from = Math.max(flushed, lead);
          if (text.length > from) { send({ type: "delta", t: text.slice(from) }); flushed = text.length; }
        }
        const f = finish(text);
        remember(f);
        // fixed lines and a sentinel that slipped through replace whatever was shown
        send({ type: "done", answer: f.answer, sources: f.sources, refused: f.kind !== "answer", kind: f.kind, ...(f.note ? { note: f.note } : {}) });
      } catch (e) {
        const kind = upstreamKind(e);
        send({ type: "error", kind, answer: fixed(kind).answer, refused: true });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { status: 200, headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no", ...cors } });
}

function sse(events: unknown[], cors: Record<string, string>): Response {
  const text = events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join("");
  return new Response(text, { status: 200, headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store", ...cors } });
}
