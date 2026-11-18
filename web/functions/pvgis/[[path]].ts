// Cloudflare Pages Function: /pvgis/<endpoint>?<query> forwards to PVGIS (Evropska komisija, JRC), which sends no CORS header.
// Only three read endpoints, short queries, cached 24 h at the edge, answers only to our own origin (Origin or Referer),
// and at most RATE_PER_MINUTE upstream calls per IP and minute (cache hits are free). Add the Cloudflare rate-limit rule from functions/README.md as well.
const UPSTREAM = "https://re.jrc.ec.europa.eu/api/v5_2";
const ALLOWED = new Set(["PVcalc", "seriescalc", "MRcalc"]);
const MAX_QUERY = 600;
const CACHE_SECONDS = 86400;
const RATE_PER_MINUTE = 20;

interface Ctx {
  request: Request;
  params: { path?: string | string[] };
  waitUntil(p: Promise<unknown>): void;
}

const isLocal = (h: string) => h === "localhost" || h === "127.0.0.1" || h === "[::1]";

/** Browsers send Origin on cross-origin requests and Referer on same-origin GETs; a missing both (curl, scripts) is rejected. Spoofable, so the rate limit below is the real wall. */
function fromOurSite(url: URL, origin: string | null, referer: string | null): boolean {
  if (isLocal(url.hostname)) return true;
  if (origin) return origin === url.origin;
  if (!referer) return false;
  try {
    return new URL(referer).origin === url.origin;
  } catch {
    return false;
  }
}

/** Counter per IP and minute in the Cache API (free, per data centre, not atomic: a soft limit). Returns true when the call may go on. */
async function underLimit(cache: Cache, ip: string): Promise<boolean> {
  const key = new Request(`https://rate.invalid/pvgis/${encodeURIComponent(ip)}/${Math.floor(Date.now() / 60000)}`);
  const hit = await cache.match(key);
  const n = hit ? Number(await hit.text()) || 0 : 0;
  if (n >= RATE_PER_MINUTE) return false;
  await cache.put(key, new Response(String(n + 1), { headers: { "cache-control": "max-age=60" } }));
  return true;
}

const json = (status: number, body: Record<string, unknown>, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", ...headers } });

export const onRequest = async ({ request, params, waitUntil }: Ctx): Promise<Response> => {
  const url = new URL(request.url);
  const origin = request.headers.get("origin");
  const sameOrigin = fromOurSite(url, origin, request.headers.get("referer"));
  const cors: Record<string, string> = sameOrigin && origin ? { "access-control-allow-origin": origin, vary: "Origin" } : { vary: "Origin" };

  if (!sameOrigin) return json(403, { error: "origin not allowed" });
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...cors, "access-control-allow-methods": "GET", "access-control-max-age": "86400" } });
  if (request.method !== "GET") return json(405, { error: "GET only" }, cors);

  const parts = Array.isArray(params.path) ? params.path : params.path ? [params.path] : [];
  const endpoint = parts.length === 1 ? parts[0] : "";
  if (!ALLOWED.has(endpoint)) return json(404, { error: "unknown endpoint" }, cors);
  if (url.search.length > MAX_QUERY) return json(414, { error: "query too long" }, cors);

  const cache = (caches as unknown as { default: Cache }).default;
  const key = new Request(url.toString(), { method: "GET" });
  const hit = await cache.match(key);
  if (hit) return hit;

  if (!(await underLimit(cache, request.headers.get("cf-connecting-ip") ?? "unknown"))) return json(429, { error: "too many requests" }, { ...cors, "retry-after": "60" });

  let up: Response;
  try {
    up = await fetch(`${UPSTREAM}/${endpoint}${url.search}`, { headers: { accept: "application/json" } });
  } catch {
    return json(502, { error: "PVGIS unreachable" }, cors);
  }
  const res = new Response(up.body, {
    status: up.status,
    headers: {
      // always JSON from our origin, never whatever PVGIS sends (security review 2026-11-11)
      "content-type": "application/json; charset=utf-8",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'",
      "cache-control": up.ok ? `public, max-age=${CACHE_SECONDS}` : "no-store",
      ...cors,
    },
  });
  if (up.ok) waitUntil(cache.put(key, res.clone()));
  return res;
};
