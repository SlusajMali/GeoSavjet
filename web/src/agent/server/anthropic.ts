// Anthropic Claude over the Messages API (REST, streamed), the optional second provider for GEO (GEO_PROVIDER=anthropic).
// Raw fetch on purpose, same as gemini.ts: the Pages Function stays dependency-free. Only the server calls this;
// the key comes from the ANTHROPIC_API_KEY secret and never reaches a browser.
// The Claude API has no free tier: it needs the site owner's own console key with credits.
//
// Stream format (Server-Sent Events): message_start, content_block_start, content_block_delta
// ({delta: {type: "text_delta", text}}), content_block_stop, message_delta ({delta: {stop_reason}}), message_stop,
// and an `error` event ({error: {type, message}}) when something breaks mid-stream.
import { sseData } from "./gemini";
import { ModelError, type ModelErrorKind, type Piece } from "./model-error";

export const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";
export const ANTHROPIC_VERSION = "2026-10-21";
/** the current fast, low-cost Claude model; override with ANTHROPIC_MODEL */
export const DEFAULT_ANTHROPIC_MODEL = "claude-haiku-5-5";

export class AnthropicError extends ModelError {}

export function anthropicBody(model: string, system: string, user: string, maxTokens: number, fast = true): Record<string, unknown> {
  return {
    model,
    max_tokens: maxTokens,
    stream: true,
    system,
    messages: [{ role: "user", content: user }],
    // short answers: least effort and no thinking (fast first words); dropped on a retry if a model rejects them
    ...(fast ? { thinking: { type: "disabled" }, output_config: { effort: "low" } } : {}),
  };
}

function errorKind(status: number, body: string): ModelErrorKind {
  if (status === 401 || status === 403 || /authentication_error|permission_error/i.test(body)) return "nokey";
  if (status === 429 || status === 529 || /rate_limit_error|overloaded_error/i.test(body)) return "limit";
  return "down";
}

export interface AnthropicOptions {
  key: string;
  model: string;
  system: string;
  user: string;
  maxTokens?: number;
  fetch?: typeof fetch;
  signal?: AbortSignal;
}

/** Yields text pieces as they arrive. Throws AnthropicError for HTTP and stream errors; a refusal ends with { blocked: true }. */
export async function* streamAnthropic(o: AnthropicOptions): AsyncGenerator<Piece> {
  const f = o.fetch ?? fetch;
  const send = (fast: boolean) =>
    f(ANTHROPIC_URL, {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": o.key, "anthropic-version": ANTHROPIC_VERSION },
      body: JSON.stringify(anthropicBody(o.model, o.system, o.user, o.maxTokens ?? 1024, fast)),
      signal: o.signal,
    });
  let res: Response;
  try {
    res = await send(true);
    // an older or newer model may reject the thinking or effort setting: try once without them
    if (res.status === 400) {
      const t = await res.text();
      if (/thinking|effort|output_config/i.test(t)) res = await send(false);
      else throw new AnthropicError(errorKind(400, t), 400, t.slice(0, 300));
    }
  } catch (e) {
    if (e instanceof ModelError) throw e;
    throw new AnthropicError("down", 0, String(e));
  }
  if (!res.ok || !res.body) {
    const t = await res.text().catch(() => "");
    throw new AnthropicError(errorKind(res.status, t), res.status, t.slice(0, 300));
  }
  for await (const json of sseData(res.body)) {
    const ev = json as { type?: string; delta?: { type?: string; text?: string; stop_reason?: string }; error?: { type?: string; message?: string } };
    if (ev.type === "content_block_delta" && ev.delta?.type === "text_delta" && typeof ev.delta.text === "string") {
      if (ev.delta.text) yield { text: ev.delta.text, blocked: false };
    } else if (ev.type === "message_delta" && ev.delta?.stop_reason === "refusal") {
      yield { text: "", blocked: true };
      return;
    } else if (ev.type === "error") {
      const t = `${ev.error?.type ?? ""} ${ev.error?.message ?? ""}`;
      throw new AnthropicError(errorKind(0, t), 0, t.slice(0, 300));
    }
  }
}
