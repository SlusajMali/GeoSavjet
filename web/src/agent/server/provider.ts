// Which language model GEO talks to. Gemini (Google AI Studio key, free tier) is the default; Anthropic Claude is an
// optional second provider, chosen with GEO_PROVIDER=anthropic. Both stream plain text pieces through the same shape,
// so the handler (limits, sentinels, sources, number check) does not care which one answered.
// Keys are read from server-side secrets only; nothing here reaches a browser.
import { DEFAULT_MODELS as GEMINI_DEFAULTS, streamGemini } from "./gemini";
import { DEFAULT_ANTHROPIC_MODEL, streamAnthropic } from "./anthropic";
import { ModelError, type Piece } from "./model-error";

export { ModelError, type ModelErrorKind, type Piece } from "./model-error";

export interface ModelCall {
  system: string;
  user: string;
  /** output cap; the provider default applies when absent */
  maxTokens?: number;
  fetch?: typeof fetch;
  signal?: AbortSignal;
}

export type ProviderName = "gemini" | "anthropic";

export interface ProviderEnv {
  GEO_PROVIDER?: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  /** comma-separated, tried in order when one model answers 429 */
  GEMINI_MODELS?: string;
  ANTHROPIC_API_KEY?: string;
  ANTHROPIC_MODEL?: string;
}

export interface Provider {
  name: ProviderName;
  /** the first (preferred) model */
  model: string;
  /** every model that may answer, in order */
  models: string[];
  /** the secret for this provider, or "" when it is not set */
  key: string;
  stream(call: ModelCall): AsyncGenerator<Piece>;
}

export function pickProvider(env: ProviderEnv): Provider {
  const name: ProviderName = (env.GEO_PROVIDER ?? "").trim().toLowerCase() === "anthropic" ? "anthropic" : "gemini";
  if (name === "anthropic") {
    const key = env.ANTHROPIC_API_KEY ?? "";
    const model = env.ANTHROPIC_MODEL || DEFAULT_ANTHROPIC_MODEL;
    // Claude's thinking shares max_tokens with the answer, so it keeps its own roomier cap
    return { name, model, models: [model], key, stream: ({ maxTokens: _unused, ...c }) => streamAnthropic({ key, model, ...c }) };
  }
  const key = env.GEMINI_API_KEY ?? "";
  const models = geminiModels(env);
  return { name, model: models[0], models, key, stream: (c) => streamModels(key, models, c) };
}

/** GEMINI_MODELS (list) wins, then a single GEMINI_MODEL, then the defaults; trimmed, no empties, no duplicates */
function geminiModels(env: ProviderEnv): string[] {
  const list = (env.GEMINI_MODELS || env.GEMINI_MODEL || "").split(",").map((m) => m.trim()).filter(Boolean);
  return list.length ? [...new Set(list)] : GEMINI_DEFAULTS;
}

/** a Gemini model that has sent nothing after this long is given up on and the next one is tried (measured: 503 after 3 to 65 s) */
export const FIRST_TOKEN_MS = 10_000;

/**
 * Free-tier quotas are per model, so a 429 on one model (per minute or per day) moves on to the next, and so does a 503
 * "high demand" (seen on gemini-3.6-flash on 2026-11-18, after 3 to 25 s of waiting). Only before the first
 * piece of text: once an answer has started it is never mixed with another model's. The last limit error is thrown when
 * every model is out.
 */
async function* streamModels(key: string, models: string[], call: ModelCall): AsyncGenerator<Piece> {
  let last: unknown;
  for (const model of models) {
    let started = false;
    let timedOut = false;
    const ctl = new AbortController();
    const stop = () => ctl.abort();
    if (call.signal?.aborted) ctl.abort();
    else call.signal?.addEventListener("abort", stop, { once: true });
    const timer = setTimeout(() => { timedOut = true; ctl.abort(); }, FIRST_TOKEN_MS);
    try {
      for await (const piece of streamGemini({ key, model, ...call, signal: ctl.signal })) {
        if (!started) clearTimeout(timer);
        started = true;
        yield piece;
      }
      return;
    } catch (e) {
      last = timedOut && !started ? new ModelError("down", 504, `${model}: no first token in ${FIRST_TOKEN_MS} ms`) : e;
      if (started || !(last instanceof ModelError) || (last.kind !== "limit" && last.status !== 503 && last.status !== 504)) throw last;
    } finally {
      clearTimeout(timer);
      call.signal?.removeEventListener("abort", stop);
    }
  }
  throw last;
}
