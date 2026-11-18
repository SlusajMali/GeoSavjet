// Free, keyless web lookup for GEO: when our own documents do not cover an on-topic question, ask Wikipedia (MediaWiki
// Action API, no key) and hand at most 2 short intro extracts to the model with title + URL. Only the masked question text
// leaves our server (no IP, no cookies). Fails open: any error or timeout gives an empty list and GEO answers without it.
// Terms: Wikimedia User-Agent policy (descriptive User-Agent), API etiquette (requests one after another, no parallel
// bursts), text under CC BY-SA 4.0 (we show title and link next to every extract). See web/functions/README.md.
import { cacheText } from "../guard";

/** language editions asked in this order, one request at a time, until one has a relevant page */
export const WIKIS = ["bs", "hr", "sr", "sh", "en"] as const;
export const WEB_CACHE_DAYS = 7;
export const WEB_TIMEOUT_MS = 3000;
/** part of the answer archive key: change it when the lookup changes what the model sees */
export const WEB_VERSION = "web1";
const MAX_SOURCES = 2;
const MAX_EXTRACT = 500;
const USER_AGENT = "GeoSavjet-GEO/1.0 (educational GIS site for Montenegro; Cloudflare Pages Function; keyless read-only lookup)";

export interface WebSource {
  title: string;
  url: string;
  extract: string;
  lang: string;
}

export interface WebDeps {
  fetch: typeof fetch;
  cache: Cache | null;
  timeoutMs?: number;
}

export function wikiUrl(lang: string, question: string): string {
  const q = new URLSearchParams({
    action: "query", format: "json", formatversion: "2", generator: "search", gsrsearch: question.slice(0, 150), gsrlimit: "4",
    gsrnamespace: "0", prop: "extracts|info", exintro: "1", explaintext: "1", exchars: String(MAX_EXTRACT), inprop: "url",
  });
  return `https://${lang}.wikipedia.org/w/api.php?${q}`;
}

interface Page { title?: string; extract?: string; fullurl?: string; index?: number }

/** keep only pages that share a word start (5 letters) with the question, so a stray search hit is not passed on */
function relevant(question: string, p: Page): boolean {
  const stems = cacheText(question).split(" ").filter((t) => t.length >= 5).map((t) => t.slice(0, 5));
  if (!stems.length) return true;
  const words = cacheText(`${p.title ?? ""} ${p.extract ?? ""}`).split(" ");
  return stems.some((s) => words.some((w) => w.startsWith(s)));
}

export async function webLookup(question: string, deps: WebDeps): Promise<WebSource[]> {
  const key = cacheText(question);
  if (!key) return [];
  const cacheKey = deps.cache ? new Request(`https://geo-web.invalid/${WEB_VERSION}/${encodeURIComponent(key).slice(0, 300)}`) : null;
  if (cacheKey) {
    const hit = await deps.cache!.match(cacheKey).catch(() => undefined);
    if (hit) {
      try { return (await hit.json()) as WebSource[]; } catch { /* a broken entry is ignored */ }
    }
  }
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), deps.timeoutMs ?? WEB_TIMEOUT_MS); // one deadline for the whole lookup
  let found: WebSource[] = [];
  let complete = true;
  try {
    for (const lang of WIKIS) {
      try {
        const res = await deps.fetch(wikiUrl(lang, question), { headers: { "user-agent": USER_AGENT, accept: "application/json" }, signal: ctl.signal });
        if (!res.ok) { complete = false; continue; }
        const pages = ((await res.json()) as { query?: { pages?: Page[] } }).query?.pages ?? [];
        found = pages
          .filter((p) => p.title && p.fullurl && p.extract?.trim() && relevant(question, p))
          .sort((a, b) => (a.index ?? 99) - (b.index ?? 99))
          .slice(0, MAX_SOURCES)
          .map((p) => ({ title: p.title!, url: p.fullurl!, extract: p.extract!.trim().slice(0, MAX_EXTRACT), lang }));
        if (found.length) break;
      } catch {
        complete = false;
        if (ctl.signal.aborted) break;
      }
    }
  } finally {
    clearTimeout(timer);
  }
  if (cacheKey && complete) {
    const days = found.length ? WEB_CACHE_DAYS : 1;
    await deps.cache!.put(cacheKey, new Response(JSON.stringify(found), { headers: { "content-type": "application/json", "cache-control": `public, max-age=${days * 86400}` } })).catch(() => undefined);
  }
  return found;
}
