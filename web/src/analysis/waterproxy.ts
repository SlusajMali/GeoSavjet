// Server-side logic of the two water proxies (Cloudflare Pages Functions in functions/kupalista and functions/hidro).
// Both sources send no CORS header, so the browser cannot call them. The proxies:
//   * answer only GET from our own origin, with a whitelist of routes and parameters;
//   * call the source politely (one small request per cache miss, a clear User-Agent) and cache the answer at the edge;
//   * return small normalised JSON {ok, fetched, data} or {ok:false, why} and never throw.
// Data use is with the consent of JP Morsko dobro and ZHMS (asked by the project partner, 2026-11).
import { compactSeries, normaliseBeach, normaliseCalendar, normaliseRound, parseZhmsSeries } from "./waterlive";

export interface ProxyDeps {
  fetch: typeof fetch;
  /** Cloudflare Cache API (caches.default); null outside Cloudflare (tests) */
  cache: Cache | null;
  waitUntil(p: Promise<unknown>): void;
  now?: () => Date;
}

const UA = "GeoSavjet/1.0 (studentski projekat; stranica Voda; podaci uz saglasnost izvora)";
const MD = "https://monitoring.morskodobro.me";
const ZHMS = "https://www.meteo.co.me/Hidrologija/aws-graph-h.php";

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", ...headers } });

function guard(request: Request): { url: URL; cors: Record<string, string> } | Response {
  const url = new URL(request.url);
  const origin = request.headers.get("origin");
  const sameOrigin = !origin || origin === url.origin;
  const cors: Record<string, string> = sameOrigin && origin ? { "access-control-allow-origin": origin, vary: "Origin" } : { vary: "Origin" };
  if (!sameOrigin) return json(403, { ok: false, why: "origin not allowed" });
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...cors, "access-control-allow-methods": "GET", "access-control-max-age": "86400" } });
  if (request.method !== "GET") return json(405, { ok: false, why: "GET only" }, cors);
  if (url.search.length > 120) return json(414, { ok: false, why: "query too long" }, cors);
  return { url, cors };
}

async function cached(key: string, ttl: number, deps: ProxyDeps, cors: Record<string, string>, make: () => Promise<{ status: number; body: unknown }>): Promise<Response> {
  const req = new Request(key, { method: "GET" });
  if (deps.cache) {
    const hit = await deps.cache.match(req);
    if (hit) {
      const h = new Headers(hit.headers);
      for (const [k, v] of Object.entries(cors)) h.set(k, v);
      return new Response(hit.body, { status: hit.status, headers: h });
    }
  }
  const { status, body } = await make();
  const ok = status === 200;
  const res = json(status, body, { "cache-control": ok ? `public, max-age=${ttl}` : "no-store", ...cors });
  if (ok && deps.cache) deps.waitUntil(deps.cache.put(req, res.clone()));
  return res;
}

/** In season (15 May to 20 October) new rounds come every ~15 days: cache 6 h. Off season: 7 days. */
export function bathingTtl(d: Date): number {
  const md = (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
  return md >= 515 && md <= 1020 ? 6 * 3600 : 7 * 86400;
}

async function mdSession(deps: ProxyDeps): Promise<string> {
  // the class names come in the language of the session: open one Montenegrin session and keep its cookie
  const r = await deps.fetch(`${MD}/?lang=me`, { headers: { "user-agent": UA }, redirect: "manual" });
  const set = r.headers.get("set-cookie") ?? "";
  const m = /JSESSIONID=([^;]+)/.exec(set);
  return m ? `JSESSIONID=${m[1]}` : "";
}

/**
 * GET /kupalista/calendar?godina=2026         sampling rounds of a season
 * GET /kupalista/round?godina=2026&rb=10       class of every beach in one round (rb=-2026: the season class)
 * GET /kupalista/beach?godina=2026&id=62       every sample of one beach (sea temperature, salinity, field notes)
 */
export async function handleKupalista(request: Request, route: string, deps: ProxyDeps): Promise<Response> {
  const g = guard(request);
  if (g instanceof Response) return g;
  const { url, cors } = g;
  const now = deps.now?.() ?? new Date();
  const y = Number(url.searchParams.get("godina"));
  if (!Number.isInteger(y) || y < 2015 || y > now.getUTCFullYear()) return json(400, { ok: false, why: "godina" }, cors);
  let form: Record<string, string> | null = null, path = "", key = "";
  if (route === "calendar") { path = "/javna/getCalendarData"; form = { godina: String(y) }; key = `calendar/${y}`; }
  else if (route === "round") {
    const rb = Number(url.searchParams.get("rb"));
    if (!Number.isInteger(rb) || !((rb >= 1 && rb <= 20) || rb === -y)) return json(400, { ok: false, why: "rb" }, cors);
    path = "/javna/crtajMapu"; form = { godina: String(y), rb: String(rb), opstina: "0", q: "" }; key = `round/${y}/${rb}`;
  } else if (route === "beach") {
    const id = Number(url.searchParams.get("id"));
    if (!Number.isInteger(id) || id < 1 || id > 100000) return json(400, { ok: false, why: "id" }, cors);
    path = `/javna/dajRezultateUzorkovanja?id=${id}&godina=${y}`; key = `beach/${y}/${id}`;
  } else return json(404, { ok: false, why: "unknown route" }, cors);
  const ttl = y < now.getUTCFullYear() ? 30 * 86400 : bathingTtl(now);
  return cached(`${url.origin}/kupalista/__cache/${key}`, ttl, deps, cors, async () => {
    try {
      const cookie = await mdSession(deps);
      const init: RequestInit = { headers: { "user-agent": UA, accept: "application/json", ...(cookie ? { cookie } : {}), ...(form ? { "content-type": "application/x-www-form-urlencoded; charset=UTF-8" } : {}) } };
      if (form) { init.method = "POST"; init.body = new URLSearchParams(form).toString(); }
      const up = await deps.fetch(MD + path, init);
      if (!up.ok) return { status: 502, body: { ok: false, why: `izvor ${up.status}` } };
      const raw = await up.json();
      const data = route === "calendar" ? normaliseCalendar(raw) : route === "round" ? normaliseRound(raw) : normaliseBeach(raw);
      return { status: 200, body: { ok: true, fetched: now.toISOString(), lang: cookie ? "me" : "unknown", data } };
    } catch (e) {
      return { status: 502, body: { ok: false, why: (e as Error).message?.slice(0, 80) || "izvor ne odgovara" } };
    }
  });
}

export const STATION_RE = /^10[A-Z0-9]{4}[12]0$/;

/**
 * GET /hidro/series?s=10PLVN10   water level and water temperature of one ZHMS station: last 7 days hourly and the newest reading.
 * ZHMS sends an incomplete TLS chain; if the Workers runtime refuses it, the answer is {ok:false, why:"tls"} and the page uses
 * the static snapshot (data-prep/scripts/19_build_water_live.py).
 */
export async function handleHidro(request: Request, route: string, deps: ProxyDeps): Promise<Response> {
  const g = guard(request);
  if (g instanceof Response) return g;
  const { url, cors } = g;
  if (route !== "series") return json(404, { ok: false, why: "unknown route" }, cors);
  const s = url.searchParams.get("s") ?? "";
  if (!STATION_RE.test(s)) return json(400, { ok: false, why: "s" }, cors);
  const now = deps.now?.() ?? new Date();
  return cached(`${url.origin}/hidro/__cache/${s}`, 30 * 60, deps, cors, async () => {
    try {
      const up = await deps.fetch(`${ZHMS}?s=${s}`, { headers: { "user-agent": UA } });
      if (!up.ok) return { status: 502, body: { ok: false, why: `izvor ${up.status}` } };
      const html = await up.text();
      const ser = compactSeries(parseZhmsSeries(html));
      if (ser.lastMs === null) return { status: 502, body: { ok: false, why: "nema očitavanja" } };
      return { status: 200, body: { ok: true, fetched: now.toISOString(), data: ser } };
    } catch (e) {
      const msg = String((e as Error).message ?? "");
      return { status: 502, body: { ok: false, why: /ssl|tls|certificate|handshake|526|525/i.test(msg) ? "tls" : msg.slice(0, 80) || "izvor ne odgovara" } };
    }
  });
}
