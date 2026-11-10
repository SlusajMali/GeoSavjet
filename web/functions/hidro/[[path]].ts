// Cloudflare Pages Function: /hidro/series?s=<station code>  Water level and water temperature of one ZHMS automatic station.
// ZHMS sends no CORS header and an incomplete TLS chain. If the Workers runtime refuses the chain, the function answers
// {ok:false, why:"tls"} and the page falls back to the static snapshot built by data-prep/scripts/19_build_water_live.py.
// Logic and tests: src/analysis/waterproxy.ts. No key. Edge cache 30 min. Data used with ZHMS's consent.
import { handleHidro } from "../../src/analysis/waterproxy";

interface Ctx {
  request: Request;
  params: { path?: string | string[] };
  waitUntil(p: Promise<unknown>): void;
}

export const onRequest = ({ request, params, waitUntil }: Ctx): Promise<Response> => {
  const parts = Array.isArray(params.path) ? params.path : params.path ? [params.path] : [];
  return handleHidro(request, parts.length === 1 ? parts[0] : "", {
    fetch: (i, init) => fetch(i, init),
    cache: (caches as unknown as { default: Cache }).default,
    waitUntil,
  });
};
