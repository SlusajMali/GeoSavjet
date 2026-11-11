// Cloudflare Pages Function: /pvgis/<endpoint>?<query> forwards to PVGIS (Evropska komisija, JRC), which sends no CORS header.
// Only three read endpoints, short queries, cached 24 h at the edge, answers only to our own origin.
const UPSTREAM = "https://re.jrc.ec.europa.eu/api/v5_2";
const ALLOWED = new Set(["PVcalc", "seriescalc", "MRcalc"]);
const MAX_QUERY = 600;
const CACHE_SECONDS = 86400;

interface Ctx {
  request: Request;
  params: { path?: string | string[] };
  waitUntil(p: Promise<unknown>): void;
}

const json = (status: number, body: Record<string, unknown>, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", ...headers } });

export const onRequest = async ({ request, params, waitUntil }: Ctx): Promise<Response> => {
  const url = new URL(request.url);
  const origin = request.headers.get("origin");
  const sameOrigin = !origin || origin === url.origin;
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
