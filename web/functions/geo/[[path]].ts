// Cloudflare Pages Function: /geo/health and /geo/ask for the GEO Savjetnik panel. All logic lives in
// src/agent/server/handler.ts (tested with vitest there); this file only hands Cloudflare's request and env to it.
// Secrets and settings (Pages project > Settings > Variables and Secrets): GEMINI_API_KEY (secret, required),
// GEMINI_MODELS (optional, comma-separated fallback chain), GEO_PER_IP_PER_HOUR / GEO_DAILY_CAP / GEO_PER_IP_PER_MIN (optional), GEO_ALLOW_EEA=1 only on a
// paid Gemini tier. Optional Claude: GEO_PROVIDER=anthropic + ANTHROPIC_API_KEY (secret, own paid key) + ANTHROPIC_MODEL.
// Optional binding: Workers AI as "AI" turns on the dense retrieval channel (bge-m3 query embeddings).
import { handleGeo, type Env } from "../../src/agent/server/handler";

interface PagesContext {
  request: Request;
  env: Env;
  waitUntil(p: Promise<unknown>): void;
}

export const onRequest = (ctx: PagesContext): Promise<Response> => handleGeo(ctx.request, ctx.env, { waitUntil: (p) => ctx.waitUntil(p) });
