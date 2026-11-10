// Cloudflare Pages Function: /kupalista/<calendar|round|beach>?godina=...  Sea bathing water of JP Morsko dobro (lab: IBM Kotor),
// which sends no CORS header. Logic and tests live in src/analysis/waterproxy.ts; this file only hands Cloudflare's request to it.
// No key, no secret. Edge cache: 6 h in season, 7 days off season, 30 days for past seasons. Data used with Morsko dobro's consent.
import { handleKupalista } from "../../src/analysis/waterproxy";

interface Ctx {
  request: Request;
  params: { path?: string | string[] };
  waitUntil(p: Promise<unknown>): void;
}

export const onRequest = ({ request, params, waitUntil }: Ctx): Promise<Response> => {
  const parts = Array.isArray(params.path) ? params.path : params.path ? [params.path] : [];
  return handleKupalista(request, parts.length === 1 ? parts[0] : "", {
    fetch: (i, init) => fetch(i, init),
    cache: (caches as unknown as { default: Cache }).default,
    waitUntil,
  });
};
