// GEO Savjetnik server for Cloudflare Pages Functions (web/functions/geo/[[path]].ts calls handleGeo).
//   GET  /geo/health  -> { ok, key, retrieval, region }            (cheap, loads nothing)
//   POST /geo/ask     -> SSE stream (Accept: text/event-stream or {stream:true}) or one JSON answer
// Chain: method and origin -> keyword router (fixed off-topic line, no model) -> EEA/UK/CH check (Gemini free tier)
// -> key -> cache (Cache API, then the D1 archive and lock when GEO_DB is bound) -> retrieval on the static index -> quota -> model (Gemini by default, Claude with GEO_PROVIDER=anthropic,
// streamed) -> fixed lines for VAN_TEME / NEMA_PODATKA, "opšte znanje" marking for OPSTE_ZNANJE, cited sources, number
// check. Keys are read from server secrets only; nothing here is sent to the browser except answers.
import {
  MAX_QUESTION, NO_DATA, OFF_TOPIC, cacheText, doseOrPriceNumbers, maskPersonal, methodQuestion, methodTool, onTopicKeyword, riskyQuestion, route, siteQuestion,
} from "../guard";
import {
  GENERAL_NOTE, PARCEL_TITLE, SENTINEL_NONE, SENTINEL_OFF, answerStart, systemPrompt, buildUserMessage, citedNumbers, dropRepeats, dropValidationLine, groupSources,
  parcelBlock, unsupportedNumbers, type Source, type Turn,
} from "./prompt";
import { SITE_GUIDE_TITLE, siteGuide } from "./site-guide";
import { answerStore, logSemantic, quantise, type AnswerStore } from "./answers";
import { cacheCounter, d1Counter, kvCounter, limitConfig, memoryCounter, takeQuota, type Counter, type D1Like, type KVLike } from "./limits";
import { ModelError, pickProvider } from "./provider";
import { GeoIndex, METHOD_DOC, isOwnDoc } from "./retrieval";
import { WEB_VERSION, webLookup, type WebSource } from "./web";

export interface Env {
  /** "gemini" (default) or "anthropic" */
  GEO_PROVIDER?: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  /** comma-separated fallback chain, tried in order on a 429 (default: gemini-3.5-flash-lite, gemini-3.6-flash) */
  GEMINI_MODELS?: string;
  /** Claude: the site owner's own console key with credits (no free tier) */
  ANTHROPIC_API_KEY?: string;
  ANTHROPIC_MODEL?: string;
  /** "1" when the project pays for Gemini: lifts the EEA/UK/CH block (free tier terms) */
  GEO_ALLOW_EEA?: string;
  /** quotas, see limits.ts (defaults 20 per visitor per hour, 300 model calls per UTC day, 6 per visitor per minute) */
  GEO_PER_IP_PER_HOUR?: string;
  GEO_DAILY_CAP?: string;
  GEO_PER_IP_PER_MIN?: string;
  /** optional D1 database: atomic quota counters, answer archive and lock (schema: functions/geo/schema.sql); the site works without it */
  GEO_DB?: D1Like;
  /** optional KV namespace for the quota counters (shared across Cloudflare locations) */
  GEO_KV?: KVLike;
  /** "0" turns the free Wikipedia lookup off */
  GEO_WEB?: string;
  /** secret for the per-visitor quota id: HMAC-SHA-256(IP + day). Without it no IP-derived value is kept and only the site-wide cap applies */
  GEO_IP_SALT?: string;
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
  /** free web lookup (Wikipedia); absent in tests that do not need it */
  web?: (question: string) => Promise<WebSource[]>;
  /** quota counter; default: GEO_DB when bound, else GEO_KV, else the Cache API, else memory */
  counter?: Counter;
}

export type Kind = "answer" | "general" | "offtopic" | "nodata" | "nokey" | "limit" | "daily" | "busy" | "down" | "region" | "bad";

/** kinds that carry a model answer (everything else is a fixed line) */
const answered = (k: Kind) => k === "answer" || k === "general";

export const MESSAGES: Record<Exclude<Kind, "answer" | "general" | "offtopic" | "nodata">, string> = {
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
/** keys of GeoContext (src/agent/geo.ts) that the pages fill in */
const KNOWN_CONTEXT = new Set(["crop", "municipality", "score", "factors", "parcel"]);
/** keys of the parcel object (src/agent/parcel-context.ts); values are short strings or numbers */
const PARCEL_KEYS = new Set(["granica", "povrsina_m2", "povrsina_ha", "satelitski_kvadrat", "zone"]);
const SECTIONS = new Set(["poljoprivreda", "poslovna", "solarni", "voda", "ekoloska", "opste"]);
/** output caps passed to the model */
export const MAX_TOKENS = 400;
export const MAX_TOKENS_METHOD = 700;
const WEB_NOTE = "Dio odgovora je iz Vikipedije, slobodne enciklopedije. Naš tim ga nije provjerio.";
const CACHE_VERSION = "geo-v7"; // v7: site guide and parcel sources, direct first sentence (2026-12-02); v6: web lookup sources (2026-11-18); v5: normalised key (2026-11-18); v4: method documents, method-question prompt, own-doc crediting

/**
 * Identical questions that arrive while the first one is still being answered share its answer instead of starting their own
 * model call (one isolate only; other isolates and data centres still ask the model themselves). `followers` keeps the model
 * call alive when the first visitor leaves but others still wait for it.
 */
interface Flight { promise: Promise<Final>; settle: (f: Final) => void; followers: number; at: number }
const flights = new Map<string, Flight>();
/** a follower stops waiting after this long and asks the model itself */
const FOLLOW_MS = 30_000;

/** part of the D1 archive key: a new index build or a new system prompt makes every older archived answer unreachable */
let promptVersion: Promise<string> | null = null;
async function sourceVersion(index: GeoIndex): Promise<string> {
  promptVersion ??= sha([...SECTIONS].map((s) => systemPrompt(false, false, s) + systemPrompt(true, true, s, true)).join("|")).then((h) => h.slice(0, 8));
  return `${index.header.built}|${await promptVersion}|${WEB_VERSION}`;
}

let memory: Counter | null = null;
const counterFor = (env: Env, deps: Deps): Counter =>
  deps.counter ?? (env.GEO_DB ? d1Counter(env.GEO_DB, deps.now) : env.GEO_KV ? kvCounter(env.GEO_KV) : deps.cache ? cacheCounter(deps.cache) : (memory ??= memoryCounter()));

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

/** the provider's own 429 / overload: a free daily quota is gone ("daily") or only the per-minute rate ("busy") */
function upstreamKind(e: unknown): Kind {
  if (!(e instanceof ModelError)) return "down";
  if (e.kind !== "limit") return e.kind;
  return /per[_ ]?day|PerDay|daily/i.test(e.message) ? "daily" : "busy";
}

export const defaultDeps = (): Deps => {
  const cache = typeof caches !== "undefined" ? (caches as unknown as { default?: Cache }).default ?? null : null;
  return {
    fetch: (...a) => fetch(...a),
    now: () => Date.now(),
    loadIndex: loadIndexFromAssets,
    cache,
    web: (q) => webLookup(q, { fetch: (...a) => fetch(...a), cache }),
  };
};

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
  /** set on the way out when the answer came from the answer archive (never stored in it) */
  fromCache?: boolean;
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
  const raw = JSON.parse(maskPersonal(s)) as Record<string, unknown>;
  // only the keys the pages really fill in reach the prompt and the shared caches; crop and municipality must be short strings
  const out: Record<string, unknown> = {};
  for (const k of KNOWN_CONTEXT) {
    const v = raw[k];
    if (v === undefined || v === null) continue;
    if ((k === "crop" || k === "municipality") && !(typeof v === "string" && v.length <= 60)) continue;
    if (k === "parcel") {
      if (typeof v !== "object" || Array.isArray(v)) continue;
      const p = Object.fromEntries(Object.entries(v as Record<string, unknown>)
        .filter(([pk, pv]) => PARCEL_KEYS.has(pk) && ((typeof pv === "string" && pv.length <= 300) || (typeof pv === "number" && Number.isFinite(pv)))));
      if (Object.keys(p).length) out[k] = p;
      continue;
    }
    out[k] = v;
  }
  return Object.keys(out).length ? out : undefined;
}

/**
 * What the exact answer cache is keyed on, or null when the answer must not be shared: it depends on the visible score and
 * factors of one map cell, or a "how does this work here" question that leans on page details beyond crop and municipality.
 * Only crop and municipality stay in the key.
 */
export function exactCacheText(section: string, context: Record<string, unknown> | undefined, question: string): string | null {
  const c = context ?? {};
  const has = (v: unknown) => v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && !v.length);
  if (Object.entries(c).some(([k, v]) => has(v) && !KNOWN_CONTEXT.has(k))) return null; // anything unexpected: never shared
  if ((has(c.crop) && typeof c.crop !== "string") || (has(c.municipality) && typeof c.municipality !== "string")) return null;
  if (has(c.score) || has(c.factors) || has(c.parcel)) return null; // one visitor's parcel is never shared
  if (methodQuestion(question) && Object.entries(c).some(([k, v]) => k !== "crop" && k !== "municipality" && has(v))) return null;
  const str = (v: unknown) => (typeof v === "string" ? v.trim().toLowerCase() : "");
  return `${section}|${str(c.crop)}|${str(c.municipality)}|${cacheText(question)}`;
}

async function sha(text: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** keyed hash: without the secret nobody can test candidate IP addresses against a stored value */
export async function hmac(secret: string, text: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const d = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text));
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
  const provider = pickProvider(env);
  // the EEA/UK/CH rule comes from the Gemini free tier terms; a paid Claude key has no such rule
  const blocked = provider.name === "gemini" && env.GEO_ALLOW_EEA !== "1" && EEA.has(country);

  if (path.endsWith("/health")) {
    if (request.method !== "GET") return json(405, { error: "GET only" }, cors);
    const key = !!provider.key;
    let daily = false;
    try {
      daily = (await counterFor(env, deps).get(`day:${new Date(deps.now()).toISOString().slice(0, 10)}`)) >= limitConfig(env).dailyCap;
    } catch { /* unknown: assume not */ }
    return json(200, { ok: true, key, model_service: key && !blocked && !daily, region: !blocked, daily, retrieval: env.AI ? "hybrid" : "bm25", provider: provider.name }, cors);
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

  // Server-Timing: where the time goes (total, loading the index + search, query embedding, model first token)
  const t0 = performance.now();
  const timing: Record<string, number> = {};
  const serverTiming = () => Object.entries({ ...timing, total: performance.now() - t0 }).map(([k, v]) => `${k};dur=${v.toFixed(1)}`).join(", ");
  let flight: Flight | null = null; // set when this request is the one calling the model for its key
  let flightKey = "";
  // D1 archive (only when GEO_DB is bound): the lock this request holds, and the write that must land before it is released
  let store: AnswerStore | null = null;
  let dbKey = "";
  let svVersion = "";
  let locked = false;
  let emb: Int8Array | null = null;
  let stored: Promise<unknown> = Promise.resolve();
  const later = (p: Promise<unknown>) => (ctx.waitUntil ? ctx.waitUntil(p) : void p);
  const settleFlight = (f: Final) => {
    if (!flight) return;
    const fl = flight;
    flight = null;
    if (flights.get(flightKey) === fl) flights.delete(flightKey);
    fl.settle(f);
    if (locked && store) {
      locked = false;
      later(stored.then(() => store!.release(dbKey)));
    }
  };
  const reply = (f: Final, status = 200) => {
    settleFlight(f);
    const payload = { answer: f.answer, sources: f.sources, refused: !answered(f.kind), kind: f.kind, ...(f.note ? { note: f.note } : {}), ...(f.fromCache ? { fromCache: true } : {}) };
    const headers = { ...cors, "server-timing": serverTiming() };
    if (!wantStream) return json(status, payload, headers);
    return sse([{ type: "done", ...payload }], headers);
  };

  // 1. fixed line for anything clearly outside GEO's scope: no model, no quota, same text every time
  if (route(question) === "offtopic") return reply(fixed("offtopic"));
  // 2. Gemini free-tier terms: no EEA / UK / CH visitors
  if (blocked) return reply(fixed("region"), 451);
  // 3. no key: say so, the panel shows it calmly
  if (!provider.key) return reply(fixed("nokey"), 503);

  // 5. cache (first question of a conversation only; follow-ups depend on the history)
  const keyText = !history.length ? exactCacheText(section, context, question) : null;
  const cacheKey = keyText && deps.cache ? new Request(`https://geo-cache.invalid/${CACHE_VERSION}/${await sha(keyText)}`) : null;
  if (cacheKey) {
    const hit = await deps.cache!.match(cacheKey).catch(() => undefined);
    if (hit) return reply({ ...((await hit.json()) as Final), fromCache: true });
  }
  // 5b. the same question is being answered right now in this isolate: wait for that answer (no second model call, no quota)
  let abortModel: AbortController | null = null;
  if (keyText) {
    const running = flights.get(keyText);
    if (running && deps.now() - running.at < FOLLOW_MS) { // an older entry is a leader that never finished: ignore it
      running.followers++;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const shared = await Promise.race([running.promise, new Promise<null>((r) => { timer = setTimeout(() => r(null), FOLLOW_MS); })]);
      clearTimeout(timer);
      // a per-visitor limit belongs to the first visitor only: this one is checked on its own below
      if (shared && shared.kind !== "limit" && shared.kind !== "region" && shared.kind !== "nokey" && shared.kind !== "down") return reply(shared);
    } else {
      let settle!: (f: Final) => void;
      const promise = new Promise<Final>((r) => { settle = r; });
      flight = { promise, settle, followers: 0, at: deps.now() };
      flightKey = keyText;
      flights.set(keyText, flight);
      // the visitor left: stop the model call, unless somebody else is waiting for the same answer
      abortModel = new AbortController();
      const fl = flight;
      request.signal?.addEventListener("abort", () => { if (!fl.followers) abortModel!.abort(); }, { once: true });
    }
  }

  // 5c. D1 archive: the exact answer of an earlier visitor, or wait for the request that is answering it right now
  if (flight && env.GEO_DB) {
    const s = answerStore(env.GEO_DB, deps.now);
    const idx = await deps.loadIndex(request, env).catch(() => null);
    if (idx) {
      store = s;
      svVersion = await sourceVersion(idx);
      dbKey = await sha(`${CACHE_VERSION}|${svVersion}|${keyText}`);
      const archived = (await s.get(dbKey)) ?? ((locked = await s.claim(dbKey)) ? null : await s.wait(dbKey));
      if (archived) {
        if (cacheKey) later(deps.cache!.put(cacheKey, new Response(JSON.stringify(archived), { headers: { "content-type": "application/json", "cache-control": "public, max-age=86400" } })).catch(() => undefined));
        return reply({ ...archived, fromCache: true });
      }
    }
  }

  // 6. retrieval
  let index: GeoIndex;
  const tIndex = performance.now();
  try {
    index = await deps.loadIndex(request, env);
  } catch {
    return reply(fixed("down"), 503);
  }
  const lastUser = [...history].reverse().find((t) => t.role === "user")?.text;
  const searchText = lastUser && question.length < 60 ? `${lastUser} ${question}` : question; // short follow-ups ("a za šljivu?")
  const tEmbed = performance.now();
  const qvec = index.hasVectors ? await embedQuery(env, searchText, index.queryDims) : null;
  if (index.hasVectors) timing.embed = performance.now() - tEmbed;
  // semantic cache, log-only: remember this question's vector with its answer, and log how close the archive already was
  if (store && dbKey && qvec) {
    const v = index.project(qvec);
    if (v) {
      emb = quantise(v);
      later(logSemantic(env.GEO_DB!, { section, sourceVersion: svVersion, question, emb, now: deps.now() }));
    }
  }
  // "koliko precizno...", "kako računate...", "zašto je ovo mjesto najbolje": our own method documents come first
  const method = methodQuestion(question) || (question.length < 60 && !!lastUser && methodQuestion(lastUser));
  const tool = method ? methodTool(searchText, section) : null;
  const found = index.search(searchText, {
    k: method ? 6 : 4,
    queryVector: qvec,
    own: method ? { prefer: tool ? METHOD_DOC[tool] : null } : null,
  });
  timing.retrieval = performance.now() - tIndex - (timing.embed ?? 0); // index load + search, without the embedding call
  // on-topic questions always reach the model (it answers from sources, else from general knowledge, marked);
  // a follow-up in a running conversation too, the model can still say VAN_TEME
  // an empty or made-up context must not open the model to any question (security review 2026-11-11)
  const hasContext = !!context && Object.keys(context).some((k) => KNOWN_CONTEXT.has(k));
  const topical = onTopicKeyword(searchText) || hasContext || history.length > 0;
  if (!found.evidence && !topical) return reply(fixed("offtopic"));

  // 7. quotas, counted only for questions that will really reach the model
  const ip = request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "anon";
  const now = deps.now();
  const visitor = env.GEO_IP_SALT ? (await hmac(env.GEO_IP_SALT, `${ip}|${new Date(now).toISOString().slice(0, 10)}`)).slice(0, 20) : null;
  const quota = await takeQuota(counterFor(env, deps), visitor, now, limitConfig(env));
  if (quota !== "ok") return reply(fixed(quota), 429);

  const { sources, blocks } = groupSources(found.hits);
  // 7b. our documents do not cover it: a free Wikipedia lookup (masked question only), at most 2 extracts, fails open
  if (!found.evidence && !method && !riskyQuestion(question) && env.GEO_WEB !== "0" && deps.web) {
    const tWeb = performance.now();
    const web = await deps.web(searchText).catch(() => [] as WebSource[]);
    timing.web = performance.now() - tWeb;
    for (const w of web.slice(0, 2)) {
      const n = sources.length + 1;
      sources.push({ n, title: w.title, url: w.url, web: true });
      blocks.push(`[${n}] WEB (Vikipedija, ${w.lang}): ${w.title}
${w.extract}`);
    }
  }
  // 7c. a question about using the site or about the visitor's parcel: the page's site guide and the parcel state are our sources
  const parcel = context?.parcel as Record<string, unknown> | undefined;
  const site = !!parcel || siteQuestion(question);
  if (site) {
    sources.push({ n: sources.length + 1, title: SITE_GUIDE_TITLE });
    blocks.push(`[${sources.length}] ${SITE_GUIDE_TITLE}
${siteGuide(section)}`);
    if (parcel) {
      sources.push({ n: sources.length + 1, title: PARCEL_TITLE });
      blocks.push(parcelBlock(sources.length, parcel, context?.crop, context?.municipality));
    }
  }
  const siteSources = sources.filter((s) => s.title === SITE_GUIDE_TITLE || s.title === PARCEL_TITLE);
  const pageContext = parcel ? Object.fromEntries(Object.entries(context!).filter(([k]) => k !== "parcel")) : context;
  const user = buildUserMessage({ question, section, context: pageContext, history, blocks });
  const earlier = history.filter((h) => h.role === "geo").map((h) => h.text);
  const evidenceText = blocks.join("\n") + "\n" + JSON.stringify(context ?? {});
  const ownTitles = new Set(found.hits.filter((h) => isOwnDoc(h.doc)).map((h) => h.title));
  const ownSources = sources.filter((s) => ownTitles.has(s.title));
  const finish = (text: string): Final => {
    const raw = text.trim();
    if (!raw || raw.startsWith(SENTINEL_NONE)) return fixed("nodata");
    if (raw.startsWith(SENTINEL_OFF) || raw.includes(SENTINEL_OFF)) return fixed("offtopic");
    const start = answerStart(raw);
    const t = dropValidationLine(dropRepeats(raw.slice(start.from).trim(), earlier), method);
    if (!t) return fixed("nodata");
    const cited = citedNumbers(t).filter((n) => n >= 1 && n <= sources.length);
    // a method answer that forgot its [n] markers but whose every number stands in our own method documents is not
    // general knowledge: it is credited to those documents (the small model sometimes drops the markers there)
    if (method && !start.general && !cited.length && ownSources.length && !unsupportedNumbers(t, evidenceText).length) {
      return { kind: "answer", answer: t, sources: ownSources };
    }
    // the same for a site or parcel answer that forgot its markers: every number in it is on the page, so it is ours
    if (site && !start.general && !cited.length && !unsupportedNumbers(t, evidenceText).length) {
      return { kind: "answer", answer: t, sources: siteSources };
    }
    // marked by the model, or no source cited at all: general knowledge, said so under the answer
    if (start.general || !cited.length) {
      // no source stands behind this: a dose, price or legal article that the sources and the page do not hold is never passed on
      const known = new Set(evidenceText.replace(/(\d)[.\s](?=\d{3}\b)/g, "$1").replace(/,/g, ".").match(/\d+(?:\.\d+)?/g) ?? []);
      if (doseOrPriceNumbers(t).some((x) => !known.has(x))) return fixed("nodata");
      return { kind: "general", answer: t.replace(/\[\d{1,2}\]/g, (m) => (cited.includes(Number(m.slice(1, -1))) ? m : "")), sources: cited.map((n) => sources[n - 1]), note: GENERAL_NOTE };
    }
    const odd = unsupportedNumbers(t, evidenceText);
    const used = cited.map((n) => sources[n - 1]);
    const note = odd.length ? "Provjerite brojeve u izvoru: neki broj iz odgovora ne piše doslovno u izvodima." : used.some((s) => s.web) ? WEB_NOTE : undefined;
    return { kind: "answer", answer: t, sources: used, ...(note ? { note } : {}) };
  };
  const remember = (f: Final) => {
    if (cacheKey && answered(f.kind)) {
      later(deps.cache!.put(cacheKey, new Response(JSON.stringify(f), { headers: { "content-type": "application/json", "cache-control": "public, max-age=86400" } })).catch(() => undefined));
    }
    if (store && dbKey && answered(f.kind)) {
      stored = store.put(dbKey, { sourceVersion: svVersion, section, question, final: f, emb });
      later(stored);
      if (Math.random() < 0.02) later(store.purge(svVersion));
    }
  };

  const tModel = performance.now();
  // short answers: about 70 words normally, about 100 for method questions (prompt.ts), with room for Bosnian token length
  const gen = provider.stream({
    system: systemPrompt(riskyQuestion(question), method, section, site),
    user,
    maxTokens: method ? MAX_TOKENS_METHOD : MAX_TOKENS,
    signal: abortModel?.signal ?? request.signal, // the visitor left: stop generating
    fetch: deps.fetch,
  });

  if (!wantStream) {
    let text = "";
    try {
      for await (const c of gen) {
        timing.ttft ??= performance.now() - tModel;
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
      // the visitor may have left: a closed stream must not stop the answer from being finished, archived and shared
      const send = (o: unknown) => { try { controller.enqueue(enc.encode(`data: ${JSON.stringify(o)}\n\n`)); } catch { /* disconnected */ } };
      let text = "";
      let flushed = -1; // -1: nothing sent yet, the start may still be a sentinel
      try {
        for await (const c of gen) {
          timing.ttft ??= performance.now() - tModel;
          if (c.blocked) { text = SENTINEL_OFF; break; }
          text += c.text;
          const t = text.trimStart();
          if (t.startsWith(SENTINEL_OFF) || t.startsWith(SENTINEL_NONE)) break;
          if (flushed < 0) {
            const start = answerStart(text);
            if (!start.ready) continue;
            // the panel can show the "opšte znanje" badge while the text is still arriving
            if (start.general) send({ type: "meta", kind: "general" });
            flushed = start.from;
          }
          if (text.length > flushed) { send({ type: "delta", t: text.slice(flushed) }); flushed = text.length; }
        }
        const f = finish(text);
        remember(f);
        settleFlight(f);
        // the header went out with the first byte, so the model's first-token time comes as its own event
        send({ type: "timing", ...Object.fromEntries(Object.entries({ ...timing, total: performance.now() - t0 }).map(([k, v]) => [k, Math.round(v * 10) / 10])) });
        // fixed lines and a sentinel that slipped through replace whatever was shown
        send({ type: "done", answer: f.answer, sources: f.sources, refused: !answered(f.kind), kind: f.kind, ...(f.note ? { note: f.note } : {}) });
      } catch (e) {
        const kind = upstreamKind(e);
        settleFlight(fixed(kind));
        send({ type: "error", kind, answer: fixed(kind).answer, refused: true });
      } finally {
        try { controller.close(); } catch { /* already closed */ }
      }
    },
  });
  return new Response(stream, { status: 200, headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no", "server-timing": serverTiming(), ...cors } });
}

function sse(events: unknown[], cors: Record<string, string>): Response {
  const text = events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join("");
  return new Response(text, { status: 200, headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store", ...cors } });
}
