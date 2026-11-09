// Cloudflare Pages Function: /geo/health and /geo/ask for the GEO Savjetnik panel. All logic lives in
// src/agent/server/handler.ts (tested with vitest there); this file only hands Cloudflare's request and env to it.
// Secrets and settings (Pages project > Settings > Variables and Secrets): GEMINI_API_KEY (secret, required),
// GEMINI_MODEL (optional), GEO_RATE_MIN / GEO_RATE_DAY (optional), GEO_ALLOW_EEA=1 only on a paid Gemini tier.
// Optional binding: Workers AI as "AI" turns on the dense retrieval channel (bge-m3 query embeddings).
import { handleGeo, type Env } from "../../src/agent/server/handler";

interface PagesContext {
  request: Request;
  env: Env;
  waitUntil(p: Promise<unknown>): void;
}

export const onRequest = (ctx: PagesContext): Promise<Response> => handleGeo(ctx.request, ctx.env, { waitUntil: (p) => ctx.waitUntil(p) });
