// Client for GEO Savjetnik. Production: the Cloudflare Pages Function on the same site (/geo, see
// src/agent/server/handler.ts, Gemini behind a server-side secret). Dev fallback: the local FastAPI + Ollama backend
// (backend/geo) when VITE_GEO_URL points at it. Both answer POST /ask and GET /health; the function can stream
// (Server-Sent Events), the FastAPI one answers with one JSON body. No key ever lives in this file or in the browser.
import { NO_DATA, NO_DATA_LEGACY, OFF_TOPIC } from "./guard";
import type { ChatSource } from "./history";

export type GeoSection = "poljoprivreda" | "poslovna" | "solarni" | "voda" | "ekoloska" | "opste";

/** What the page tells GEO about the visitor's current view (crop, municipality, score, factors ...). Treated as data. */
export interface GeoContext {
  crop?: string;
  municipality?: string;
  score?: number;
  factors?: { name: string; value: string }[];
  [key: string]: unknown;
}

/** "general": answered (partly) from general knowledge, not from our sources; shown with a badge and a note */
export type ReplyKind = "answer" | "general" | "offtopic" | "nodata" | "nokey" | "limit" | "daily" | "busy" | "down" | "region" | "bad";

export interface GeoReply {
  kind: ReplyKind;
  answer: string;
  sources: ChatSource[];
  note?: string;
  /** the server answered from its archive of earlier answers */
  fromCache?: boolean;
}

export interface AskRequest {
  question: string;
  section: GeoSection;
  context?: GeoContext;
  history?: { role: "user" | "geo"; text: string }[];
}

/** ready: answers. nokey: the server has no Gemini key yet. region: EEA/UK/CH visitor on the free tier. down: unreachable. */
export type GeoHealth = "ready" | "nokey" | "region" | "daily" | "down";

export const GEO_DOWN = "GEO trenutno ne može da odgovori. Pokušajte ponovo malo kasnije.";
const OLD_REFUSAL = "To nema veze s ovom pretragom";

export const geoBaseUrl = (): string => {
  const env = (import.meta as { env?: Record<string, string | undefined> }).env;
  return (env?.VITE_GEO_URL || "/geo").replace(/\/+$/, "");
};

type Fetch = typeof fetch;

export interface GeoClient {
  health(): Promise<GeoHealth>;
  /** `onDelta` gets the whole text so far, every time a piece arrives (streaming servers only) */
  ask(req: AskRequest, onDelta?: (textSoFar: string) => void, signal?: AbortSignal, onKind?: (kind: ReplyKind) => void): Promise<GeoReply>;
}

/** only http(s) links reach an href (a javascript: URL from a bad index or backend never does) */
export const safeUrl = (u?: unknown): string | undefined => (typeof u === "string" && /^https?:\/\//i.test(u) ? u : undefined);

/** turn any server JSON into a reply (the FastAPI backend has no `kind`, so it is read from the fixed lines) */
export function toReply(body: unknown, status = 200): GeoReply {
  const b = (body ?? {}) as { answer?: unknown; sources?: unknown; refused?: unknown; note?: unknown; kind?: unknown; fromCache?: unknown };
  const answer = typeof b.answer === "string" ? b.answer : "";
  const sources = Array.isArray(b.sources)
    ? (b.sources as ChatSource[]).filter((s) => s && typeof s.title === "string").map((s) => ({ ...(s.n ? { n: s.n } : {}), title: s.title, ...(safeUrl(s.url) ? { url: safeUrl(s.url) } : {}), ...(s.web === true ? { web: true } : {}) }))
    : [];
  let kind: ReplyKind;
  if (typeof b.kind === "string") kind = b.kind as ReplyKind;
  else if (status === 429) kind = "limit";
  else if (status >= 500 || !answer) kind = "down";
  else if (answer === NO_DATA || answer === NO_DATA_LEGACY) kind = "nodata";
  else if (b.refused || answer.startsWith(OLD_REFUSAL)) kind = "offtopic";
  else kind = "answer";
  const fixedAnswer = kind === "offtopic" ? OFF_TOPIC : kind === "down" && !answer ? GEO_DOWN : answer;
  return { kind, answer: fixedAnswer, sources: kind === "answer" || kind === "general" ? sources : [], ...(typeof b.note === "string" && b.note ? { note: b.note } : {}), ...(b.fromCache === true && (kind === "answer" || kind === "general") ? { fromCache: true } : {}) };
}

/** read our SSE protocol: {type:"delta",t} ... {type:"done", ...reply} or {type:"error", kind, answer} */
export async function readStream(body: ReadableStream<Uint8Array>, onDelta?: (text: string) => void, onKind?: (kind: ReplyKind) => void): Promise<GeoReply> {
  const reader = body.getReader();
  const dec = new TextDecoder();
  let buf = "", text = "";
  let final: GeoReply | null = null;
  const handle = (line: string) => {
    if (!line.startsWith("data:")) return;
    let ev: { type?: string; t?: string } & Record<string, unknown>;
    try { ev = JSON.parse(line.slice(5).trim()); } catch { return; }
    if (ev.type === "delta" && typeof ev.t === "string") {
      text += ev.t;
      onDelta?.(text);
    } else if (ev.type === "meta" && ev.kind === "general") {
      onKind?.("general");
    } else if (ev.type === "done" || ev.type === "error") {
      final = toReply(ev);
    }
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (value) buf += dec.decode(value, { stream: true });
    const lines = buf.split(/\r?\n/);
    buf = lines.pop() ?? "";
    lines.forEach(handle);
    if (done) break;
  }
  if (buf) handle(buf);
  if (final) return final;
  return text ? { kind: "answer", answer: text, sources: [] } : { kind: "down", answer: GEO_DOWN, sources: [] };
}

export function createGeoClient(base = geoBaseUrl(), doFetch: Fetch = (...a) => fetch(...a)): GeoClient {
  // `hold`: keep the timeout running after the headers arrive (a stalled stream is still cut); the caller clears it
  const timed = async (url: string, init: RequestInit | undefined, ms: number, outer?: AbortSignal, hold?: { clear?: () => void }) => {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), ms);
    const stop = () => ctl.abort();
    if (outer?.aborted) ctl.abort();
    else outer?.addEventListener("abort", stop, { once: true });
    const clear = () => { clearTimeout(t); outer?.removeEventListener("abort", stop); };
    if (hold) hold.clear = clear;
    try {
      return await doFetch(url, { ...init, signal: ctl.signal });
    } catch (e) {
      clear();
      throw e;
    } finally {
      if (!hold) clear();
    }
  };
  return {
    async health() {
      try {
        const res = await timed(`${base}/health`, undefined, 8000);
        if (!res.ok) return "down";
        const j = (await res.json().catch(() => null)) as { key?: boolean; region?: boolean; daily?: boolean; model_service?: boolean } | null;
        if (!j) return "down";
        if (j.region === false) return "region";
        if (j.key === false) return "nokey";
        if (j.daily === true) return "daily";
        return j.model_service === false ? "down" : "ready";
      } catch {
        return "down";
      }
    },
    async ask(req, onDelta, signal, onKind) {
      let res: Response;
      const hold: { clear?: () => void } = {};
      try {
        res = await timed(`${base}/ask`, {
          method: "POST",
          headers: { "content-type": "application/json", accept: "text/event-stream, application/json" },
          // `topic` keeps the local FastAPI backend happy; the Pages Function reads `section`
          body: JSON.stringify({ ...req, topic: req.context ? "pretraga" : "kultura", stream: true }),
        }, 90_000, signal, hold);
      } catch {
        return { kind: "down", answer: GEO_DOWN, sources: [] };
      }
      const type = res.headers.get("content-type") ?? "";
      if (type.includes("text/event-stream") && res.body) {
        try {
          return await readStream(res.body, onDelta, onKind);
        } catch {
          return { kind: "down", answer: GEO_DOWN, sources: [] };
        } finally {
          hold.clear?.();
        }
      }
      const body = await res.json().catch(() => null).finally(() => hold.clear?.());
      if (!body) return { kind: res.status === 429 ? "limit" : "down", answer: GEO_DOWN, sources: [] };
      return toReply(body, res.status);
    },
  };
}
