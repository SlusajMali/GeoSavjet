// Gemini API over REST (Google AI Studio key, free tier). Only the server calls this; the key never reaches a browser.
// streamGenerateContent with alt=sse returns one GenerateContentResponse JSON per "data:" line.
import { ModelError, type ModelErrorKind } from "./model-error";

export const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
/**
 * Explicit model chain, tried in order (quotas are per model): the fast lite model first (owner choice, 2026-11-18), the slower
 * gemini-3.6-flash only when lite is out of quota or busy. Both names are listed by the models endpoint for the owner's key
 * (2026-11-18). "gemini-3.5-flash" is not used: Google now routes it silently to gemini-3.6-flash. Override with GEMINI_MODELS
 * (comma-separated) or a single GEMINI_MODEL.
 */
export const DEFAULT_MODELS = ["gemini-3.5-flash-lite", "gemini-3.6-flash"];

export type GeminiErrorKind = ModelErrorKind;

export class GeminiError extends ModelError {}

export function requestBody(model: string, system: string, user: string, maxTokens: number, thinking = true): Record<string, unknown> {
  const generationConfig: Record<string, unknown> = { maxOutputTokens: maxTokens };
  if (thinking) {
    // Gemini 3 and later take a thinking level; 2.x Flash takes a budget (0 = off). Least thinking: fast, cheap, enough here.
    const major = Number(/gemini-(\d+)/.exec(model)?.[1] ?? 0);
    generationConfig.thinkingConfig = major >= 3 ? { thinkingLevel: "minimal" } : { thinkingBudget: 0 };
  }
  return {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: "user", parts: [{ text: user }] }],
    generationConfig,
  };
}

/** text of one streamed GenerateContentResponse (thought parts skipped); `blocked` when the prompt or answer was stopped */
export function chunkText(json: unknown): { text: string; blocked: boolean; finish?: string } {
  const j = json as {
    candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
    promptFeedback?: { blockReason?: string };
  };
  if (j?.promptFeedback?.blockReason) return { text: "", blocked: true };
  const c = j?.candidates?.[0];
  const text = (c?.content?.parts ?? []).filter((p) => !p.thought && typeof p.text === "string").map((p) => p.text).join("");
  const finish = c?.finishReason;
  return { text, blocked: finish === "SAFETY" || finish === "PROHIBITED_CONTENT" || finish === "BLOCKLIST", finish };
}

/** Split an SSE byte stream into the JSON payloads of its "data:" lines. */
export async function* sseData(body: ReadableStream<Uint8Array>): AsyncGenerator<unknown> {
  const reader = body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (value) buf += dec.decode(value, { stream: true });
      let cut: number;
      while ((cut = buf.search(/\r?\n\r?\n/)) >= 0) {
        const event = buf.slice(0, cut);
        buf = buf.slice(cut).replace(/^\r?\n\r?\n/, "");
        const data = event.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trimStart()).join("\n");
        if (data && data !== "[DONE]") {
          try { yield JSON.parse(data); } catch { /* a broken line is skipped */ }
        }
      }
      if (done) break;
    }
    const rest = buf.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trimStart()).join("\n");
    if (rest) { try { yield JSON.parse(rest); } catch { /* ignore */ } }
  } finally {
    reader.releaseLock();
  }
}

function errorKind(status: number, body: string): GeminiErrorKind {
  if (status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(body)) return "limit";
  if (status === 401 || status === 403 || /API_KEY_INVALID|API key not valid|PERMISSION_DENIED/i.test(body)) return "nokey";
  return "down";
}

export interface StreamOptions {
  key: string;
  model: string;
  system: string;
  user: string;
  maxTokens?: number;
  fetch?: typeof fetch;
  signal?: AbortSignal;
}

/** Yields text pieces as they arrive. Throws GeminiError for HTTP errors; a blocked answer ends with { blocked: true }. */
export async function* streamGemini(o: StreamOptions): AsyncGenerator<{ text: string; blocked: boolean }> {
  const f = o.fetch ?? fetch;
  const url = `${GEMINI_BASE}/${encodeURIComponent(o.model)}:streamGenerateContent?alt=sse`;
  const send = (thinking: boolean) =>
    f(url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": o.key },
      body: JSON.stringify(requestBody(o.model, o.system, o.user, o.maxTokens ?? 600, thinking)),
      signal: o.signal,
    });
  let res: Response;
  try {
    res = await send(true);
    // an older or newer model may reject the thinking setting: try once without it
    if (res.status === 400) {
      const t = await res.text();
      if (/thinking/i.test(t)) res = await send(false);
      else throw new GeminiError(errorKind(400, t), 400, t.slice(0, 300));
    }
  } catch (e) {
    if (e instanceof GeminiError) throw e;
    throw new GeminiError("down", 0, String(e));
  }
  if (!res.ok || !res.body) {
    const t = await res.text().catch(() => "");
    throw new GeminiError(errorKind(res.status, t), res.status, t.slice(0, 300));
  }
  for await (const json of sseData(res.body)) {
    const c = chunkText(json);
    if (c.text || c.blocked) yield { text: c.text, blocked: c.blocked };
    if (c.blocked) return;
  }
}
