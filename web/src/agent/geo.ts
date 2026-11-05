// Client for the GEO Savjetnik backend (backend/geo, FastAPI). Contract: POST /ask {question, topic, context} ->
// {answer, sources:[{title,url}], refused, note?}; GET /health. No key here, the model lives on our own host.

export type GeoTopic = "pretraga" | "kultura" | "bolesti" | "zemljiste_voda" | "podrske";

export interface GeoContext {
  crop?: string;
  municipality?: string;
  score?: number;
  factors?: { name: string; value: string }[];
}

export interface GeoAnswer {
  answer: string;
  sources: { title: string; url?: string }[];
  refused: boolean;
  note?: string;
}

export const GEO_TOPICS: { id: GeoTopic; label: string }[] = [
  { id: "pretraga", label: "Ova pretraga" },
  { id: "kultura", label: "Kultura" },
  { id: "bolesti", label: "Bolesti i štetočine" },
  { id: "zemljiste_voda", label: "Zemljište i voda" },
  { id: "podrske", label: "Podrške" },
];

/** The three states the panel shows. Everything else on the page keeps working when GEO is down. */
export const GEO_WAKING = "GEO se budi";
export const GEO_DOWN = "GEO trenutno nije dostupan, pokušajte kasnije";
export const GEO_ANSWERING = "GEO odgovara";
export const GEO_OFFLINE = GEO_DOWN;

/** ready: backend and model answer. waking: no answer yet (a free host can need a while to start). down: backend up but model not. */
export type GeoHealth = "ready" | "waking" | "down";

export const geoBaseUrl = (): string => {
  const env = (import.meta as { env?: Record<string, string | undefined> }).env;
  return (env?.VITE_GEO_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");
};

type Fetch = typeof fetch;

export interface GeoClient {
  /** true when the backend answers /health quickly */
  available(): Promise<boolean>;
  /** one slow-tolerant health probe (8 s): "waking" when nothing answered, "down" when the backend answers but its model does not */
  probe(): Promise<GeoHealth>;
  /** throws GeoUnavailable when the backend is down or too slow */
  ask(question: string, topic: GeoTopic, context?: GeoContext): Promise<GeoAnswer>;
}

export class GeoUnavailable extends Error {}

export function createGeoClient(base = geoBaseUrl(), doFetch: Fetch = (...a) => fetch(...a)): GeoClient {
  const timed = async (url: string, init: RequestInit | undefined, ms: number) => {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), ms);
    try {
      return await doFetch(url, { ...init, signal: ctl.signal });
    } finally {
      clearTimeout(t);
    }
  };
  return {
    async available() {
      try {
        const res = await timed(`${base}/health`, undefined, 2500);
        return res.ok;
      } catch {
        return false;
      }
    },
    async probe() {
      try {
        const res = await timed(`${base}/health`, undefined, 8000);
        if (!res.ok) return "waking";
        const j = (await res.json().catch(() => null)) as { model_service?: boolean } | null;
        return j && j.model_service === false ? "down" : "ready";
      } catch {
        return "waking";
      }
    },
    async ask(question, topic, context) {
      let res: Response;
      try {
        res = await timed(`${base}/ask`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ question, topic, context }),
        }, 60_000);
      } catch {
        throw new GeoUnavailable(GEO_OFFLINE);
      }
      // 429 (rate limit) and 503 (model down) still carry a readable Bosnian answer in the body
      if (!res.ok && res.status !== 429 && res.status !== 503) throw new GeoUnavailable(GEO_OFFLINE);
      const body = (await res.json().catch(() => null)) as Partial<GeoAnswer> | null;
      if (!body || typeof body.answer !== "string") throw new GeoUnavailable(GEO_OFFLINE);
      return { answer: body.answer, sources: body.sources ?? [], refused: !!body.refused, note: body.note };
    },
  };
}
