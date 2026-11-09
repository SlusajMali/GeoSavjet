// Which language model GEO talks to. Gemini (Google AI Studio key, free tier) is the default; Anthropic Claude is an
// optional second provider, chosen with GEO_PROVIDER=anthropic. Both stream plain text pieces through the same shape,
// so the handler (limits, sentinels, sources, number check) does not care which one answered.
// Keys are read from server-side secrets only; nothing here reaches a browser.
import { DEFAULT_MODEL as GEMINI_DEFAULT, streamGemini } from "./gemini";
import { DEFAULT_ANTHROPIC_MODEL, streamAnthropic } from "./anthropic";
import type { Piece } from "./model-error";

export { ModelError, type ModelErrorKind, type Piece } from "./model-error";

export interface ModelCall {
  system: string;
  user: string;
  fetch?: typeof fetch;
  signal?: AbortSignal;
}

export type ProviderName = "gemini" | "anthropic";

export interface ProviderEnv {
  GEO_PROVIDER?: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  ANTHROPIC_API_KEY?: string;
  ANTHROPIC_MODEL?: string;
}

export interface Provider {
  name: ProviderName;
  model: string;
  /** the secret for this provider, or "" when it is not set */
  key: string;
  stream(call: ModelCall): AsyncGenerator<Piece>;
}

export function pickProvider(env: ProviderEnv): Provider {
  const name: ProviderName = (env.GEO_PROVIDER ?? "").trim().toLowerCase() === "anthropic" ? "anthropic" : "gemini";
  if (name === "anthropic") {
    const key = env.ANTHROPIC_API_KEY ?? "";
    const model = env.ANTHROPIC_MODEL || DEFAULT_ANTHROPIC_MODEL;
    return { name, model, key, stream: (c) => streamAnthropic({ key, model, ...c }) };
  }
  const key = env.GEMINI_API_KEY ?? "";
  const model = env.GEMINI_MODEL || GEMINI_DEFAULT;
  return { name, model, key, stream: (c) => streamGemini({ key, model, ...c }) };
}
