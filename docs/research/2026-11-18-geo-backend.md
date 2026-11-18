# GEO caching, speed and backend: research and design (2026-11-18)

Scope: audit of the GEO path, free-tier facts, a design (nothing is built), and an implementation order.
All pages below were opened on 2026-11-18. "Page date" is the "Last updated" line shown on the page; where a page shows none, it says "none shown".
Numbers marked ESTIMATE are my own reasoning from the code, not measurements. No production URL was called and no secret was read or printed.

---

## 1. Verdict and answer to the 100-users question

**If 100 users ask the same question at the same moment, GEO calls Gemini up to 100 times. It does not answer once and share.**
Reason, from the code: the only answer cache is written after the model has finished (`web/src/agent/server/handler.ts:306-311`, called at `:327` and `:354`), and it is read at `:244-247`, before anything else is in flight. Questions that arrive while the first one is still streaming (about 3-8 s, ESTIMATE) all miss the cache and each one starts its own Gemini request. There is no in-flight sharing anywhere.

What limits the damage today:
- Each real model call is counted (`handler.ts:278`) and the site-wide cap is `GEO_DAILY_CAP`, default 300 per UTC day (`limits.ts:212`). 100 identical simultaneous questions would use a third of that in seconds.
- Per visitor: 6 per minute and 20 per hour (`limits.ts:212`). 100 different people are not stopped by this.
- Gemini free-tier limits (per-minute and per-day) are per project and **not published as fixed numbers** (official rate-limits page: "view your active rate limits in AI Studio"). Past some point Gemini answers 429 and GEO shows "zauzet" or "dnevni limit" (`handler.ts:103-107`, messages at `:59-68`). So it degrades with a polite message, it does not crash.
- The counters are not atomic. KV counter is read-then-write (`limits.ts:140-143`), Cache API counter is read-then-write (`limits.ts:157-160`) and per data centre. Under 100 simultaneous requests, several read the same value, so the cap can be overshot by a lot, not "a few".

Does it crash or slow down? It does not crash (errors map to fixed Bosnian lines). It can slow down: every request is its own Function invocation and its own Gemini stream, and a 429 from Gemini arrives immediately, so the unlucky ones get "zauzet" fast rather than waiting.

**Why it feels slow (what I can and cannot say).** I could not measure production: the deploy has not happened yet according to CLAUDE.md section 4 (status 2026-11-11). The likely causes, in order of my confidence:
1. If the owner tested with `VITE_GEO_URL` pointing at the local FastAPI backend, every answer waits for a CPU-only 7B model: 6-35 s (`backend/README.md`, "How a question is handled" step 7 and "Known limits"). (`web/.env.local` does not exist now, so this applies only if it was set earlier.)
2. In `npm run dev` there is no Cache API (`typeof caches` is undefined in Node, `handler.ts:113`), so nothing is ever cached and a repeated question costs a full model call each time.
3. The configured model `gemini-3.5-flash` "is no longer available in Google AI Studio; the endpoint is not shutting down and automatically routes API requests to gemini-3.6-flash" (Gemini deprecations page, row for `gemini-3.5-flash`). So GEO is already running on 3.6 Flash, whose speed and free quota differ from what was chosen on 2026-11-11. Check this in AI Studio.
4. Cold isolate: the first request in each Cloudflare isolate downloads about 6.4 MB (`index.bin` 5.16 MB + `vectors.bin` 1.22 MB, `web/public/geo/`) before it can search (`handler.ts:84-100`). ESTIMATE 100-500 ms, once per isolate.
5. Gemini first-token latency itself, ESTIMATE 0.5-2 s with `thinkingLevel: "minimal"` (`gemini.ts:18`).

**Recommended stack (all free, no card):**
- Cloudflare Pages Functions (already used) for serving; Cloudflare **D1** as the one database for answers, semantic cache, in-flight locks and quota counters; Workers AI `@cf/baai/bge-m3` for query embeddings (already wired, `handler.ts:161-182`, needs the `AI` binding switched on); Cloudflare Cache API as the fast first layer; browser HTTP cache (via `_headers`) for the big static data files.
- No Durable Objects and no Supabase needed for GEO. D1 `INSERT OR IGNORE` gives a real cross-isolate lock without a separate Worker.
- Gemini stays the model, with a fallback chain across free models (quotas are per model).
- Web search grounding is **not free** through the API (section 3, section 7). GEO already uses its own knowledge, honestly labelled (`OPSTE_ZNANJE` flow); keep that.

Expected result: repeated or near-identical questions answered in about 30-300 ms without Gemini; 100 identical simultaneous questions cost 1 Gemini call; a burst of 100 different questions is still bounded by Gemini's free per-minute limit, and the surplus gets a calm "zauzet, pokušajte za minut" message.

---

## 2. Audit (file:line)

Production path: `web/functions/geo/[[path]].ts:15` calls `handleGeo` in `web/src/agent/server/handler.ts`. Retrieval runs **inside the Cloudflare Pages Function** on static files, not in `backend/`. The FastAPI backend (`backend/geo/`) is only the local dev fallback (`web/functions/README.md`, `backend/README.md` "GEO on Cloudflare").

| Topic | Fact | Where |
|---|---|---|
| Request chain | method/origin, off-topic keyword router (no model), EEA/UK/CH block, key check, cache, retrieval, quota, model | `handler.ts:185-313` |
| Retrieval index | static `public/geo/index.bin` (chunks + BM25 + synonyms) and `vectors.bin` (bge-m3, PCA to 128 dims, int8); loaded once per isolate | `handler.ts:82-100`, `retrieval.ts:97-130` |
| Dense channel | only when a Workers AI binding `AI` exists; embeds the query with `@cf/baai/bge-m3`, 2.5 s timeout; otherwise BM25 only. Whether `AI` is bound in production is not recorded anywhere; `/geo/health` shows `retrieval: "hybrid"` or `"bm25"` (`handler.ts:207`) | `handler.ts:94, 161-182, 258` |
| Retrieval cost | measured by the team: about 2 ms BM25 only, about 5.5 ms with dense, on a laptop; free Worker CPU limit is 10 ms | `backend/README.md` "Measured", `retrieval.ts:310-358` |
| Hits sent to model | k=4 chunks (k=6 for method questions), grouped by document | `handler.ts:262-266`, `prompt.ts:79-94` |
| Prompt size | system prompt of about 8 long Bosnian paragraphs (`prompt.ts:20-53`) + page context (up to 3000 chars, `handler.ts:152`) + 4 chunks of about 800 chars (`backend/geo/chunking.py`) + up to 4 history turns of 400 chars (`prompt.ts:118`). ESTIMATE 2.5-4k input tokens | `prompt.ts:112-123` |
| Model | provider `gemini`, default `gemini-3.5-flash` (`gemini.ts:7`), which Google now routes to 3.6 Flash; optional Claude is paid only | `gemini.ts:7`, `provider.ts:275-285` |
| Output cap | `maxTokens ?? 600` (`gemini.ts:91`); the handler passes none (`handler.ts:313`), prompts ask for about 70 words | `gemini.ts:91` |
| Thinking | `thinkingLevel: "minimal"` for Gemini 3+, retry without it on a 400 | `gemini.ts:13-25, 87-102` |
| Streaming | SSE to the browser; first characters held back until it is clear the text is not a sentinel (`VAN_TEME`, `NEMA_PODATKA`, `OPSTE_ZNANJE`) | `handler.ts:331-365`, `prompt.ts:138-150` |
| Browser client | 90 s timeout, SSE reader; a non-stream reply is typed out word by word, so a cache hit also animates | `web/src/agent/geo.ts:127-150`, `web/src/site/geo-chat.ts:362-364` |
| Caching | exact-match only, Cache API (`caches.default`), key = SHA-256 of `section|context|normalise(question)`, first question of a conversation only (no history), stored 86400 s, only `answer`/`general` kinds | `handler.ts:241-247, 306-311` |
| Normalisation | lowercase, `đ`->`dj`, strip diacritics, collapse spaces. Punctuation, word order, stop words and synonyms are not normalised, so "Kako se sadi maslina?" and "kako se sadi maslina" are two keys | `guard.ts:16-18` |
| Context in key | the whole page `context` object is hashed in, so the same question asked with a different crop/municipality/score is a different entry; on pages without context it hits well | `handler.ts:242` |
| Cache scope | Cache API is per data centre, not global. Docs: "assets ... per-data-center basis"; Pages Functions have functional Cache operations on `*.pages.dev` too (Cache API page, line "Workers deployed to custom domains have access to functional cache operations. So do Pages functions, whether attached to custom domains or *.pages.dev"). This corrects `web/functions/README.md` ("Cache API writes may be ignored on `*.pages.dev`") | `handler.ts:113` |
| Coalescing | none | n/a |
| Rate limiting | per visitor per hour (20), per minute (6, in isolate memory), site-wide day cap (300); visitor = hash of IP+day; counters in KV if `GEO_KV` bound, else Cache API, else memory; a failing counter falls back to memory | `limits.ts:136-239`, `handler.ts:275-279` |
| KV counter cost | 2 writes per model question, free KV allows 1,000 writes/day, so about 500 questions/day; plus the race above | `limits.ts:140-143, 232-233` |
| Abort handling | the provider call gets no `signal`, so when a visitor closes the panel Gemini keeps generating and the call stays counted | `handler.ts:313` |
| Error handling | Gemini 429 per-day -> `daily`, per-minute -> `busy`, other -> `down`; fixed Bosnian lines; stream sends an `error` event | `handler.ts:103-107, 322-325, 357-359` |
| General knowledge | already implemented: `OPSTE_ZNANJE` -> `kind: "general"` + note "Ovo je opšte znanje, nije iz naših izvora..." | `prompt.ts:9-13`, `handler.ts:299-302` |
| Web lookup | none | n/a |
| Static data | `public/data` is 165 MB, 527 files, largest `suitability/niksic/all.bin.gz` 6.8 MB; Pages default header is `Cache-Control: public, max-age=0, must-revalidate` plus `ETag`, so every visit revalidates each file (a 304 per file, not a re-download) | `find` on `web/public/data`; Pages "Serving Pages" page; `web/public/_headers` sets no cache rule |
| Browser-side storage | no service worker, no IndexedDB, no Cache Storage use (grep over `web/src`) | grep |

Latency breakdown, ESTIMATE for a cold miss in production (no measurement possible yet):
- network + Function start: 20-80 ms
- cold isolate index download: 100-500 ms, only the first request per isolate
- retrieval CPU: 2-6 ms (measured on laptop by the team)
- query embedding (Workers AI), only if bound: 50-300 ms, capped at 2.5 s (`handler.ts:165`)
- Gemini time to first token: 0.5-2 s
- streaming 70-100 words: 1-3 s
- **retrieval is under 10% of the time; the model call is 80-90%.** To confirm, add one `Server-Timing` header (section 5, step 0).

Gemini's own prompt caching does not help here: implicit caching needs at least 4,096 input tokens for Gemini 3.6/3.8 Flash (Gemini "Context caching" page) and our prompt is probably below that; explicit context caching is "Not available" on the free tier (pricing page, Gemini 3.5 Flash-Lite row).

---

## 3. Free-tier facts (every limit with the page I opened)

### Cloudflare (no card needed, per `design/deploy-guide.md` 2.1)

| Item | Free limit | URL | Page date |
|---|---|---|---|
| Pages Functions / Workers requests | 100,000 per day, resets 00:00 UTC; static asset requests are free and unlimited; over the limit gives Error 1027 | https://developers.cloudflare.com/workers/platform/limits/ and https://developers.cloudflare.com/pages/functions/pricing/ | Nov 13, 2026 / Sep 8, 2026 |
| CPU time per request | 10 ms (waiting on network, KV, DB does not count) | https://developers.cloudflare.com/workers/platform/limits/ | Nov 13, 2026 |
| Subrequests per invocation | 50 (internal services 1,000); 6 simultaneous connections waiting for headers | same | Nov 13, 2026 |
| `waitUntil` after response | up to 30 s | same | Nov 13, 2026 |
| Pages static files | 20,000 files per site, 25 MiB per file | https://developers.cloudflare.com/pages/platform/limits/ | Sep 5, 2026 |
| Pages `_headers` | up to 100 rules, 2,000 chars per line; default `Cache-Control: public, max-age=0, must-revalidate`; conflicting `Cache-Control` rules join into a broken value unless the default is detached with `! Cache-Control` | https://developers.cloudflare.com/pages/configuration/headers/ and https://developers.cloudflare.com/pages/configuration/serving-pages/ | Nov 12 / Nov 11, 2026 |
| Workers KV | 100,000 reads/day, 1,000 writes/day, 1 write per second per key, 1 GB, value 25 MiB | https://developers.cloudflare.com/kv/platform/limits/ | Oct 30, 2026 |
| Cache API | free; per data centre; `cache.delete` purges only the local data centre; no stale-while-revalidate with `put`/`match` | https://developers.cloudflare.com/workers/runtime-apis/cache/ | Oct 29, 2026 |
| **D1** | reads 5 million rows/day, writes 100,000 rows/day, storage 5 GB total, 10 databases, 10 GB per database; over a daily limit queries fail until 00:00 UTC; no egress charge; one DB handles queries one at a time (1 ms query = up to about 1,000 qps) | https://developers.cloudflare.com/d1/platform/pricing/ and https://developers.cloudflare.com/d1/platform/limits/ | Oct 30, 2026 / none shown |
| Durable Objects | available on Free, **SQLite-backed only**; 100,000 requests/day, 13,000 GB-s/day, 5 M rows read/day, 100 k rows written/day, 5 GB; a DO class cannot be created inside a Pages project, it needs its own Worker bound to Pages | https://developers.cloudflare.com/durable-objects/platform/pricing/ and https://developers.cloudflare.com/pages/functions/bindings/ | Nov 13 / Nov 12, 2026 |
| R2 | pricing page opened but not needed in this design | https://developers.cloudflare.com/r2/pricing/ | Oct 30, 2026 |
| Vectorize | 30 million queried vector dimensions/month, 5 million stored dimensions, 100 indexes, max 1,536 dims, 20 M vectors per index | https://developers.cloudflare.com/vectorize/platform/pricing/ and https://developers.cloudflare.com/vectorize/platform/limits/ | Oct 30, 2026 |
| Workers AI | 10,000 Neurons/day free, then billing at $0.011 per 1,000 Neurons **only on the Paid plan**; `@cf/baai/bge-m3` = 1,075 neurons per million input tokens (so a 30-token question is about 0.03 neuron, under 1% of the daily free amount for 100 questions); context window 60,000 tokens; zero data retention | https://developers.cloudflare.com/workers-ai/platform/pricing/ and https://developers.cloudflare.com/workers-ai/models/bge-m3/ | Nov 12, 2026 / none shown |

Consequences:
- Vectorize is not needed: our semantic cache will hold at most a few thousand short questions. At 128 int8 dims (the same PCA projection already in `vectors.bin`) that is under 1 MB, comparable in JS in under 1 ms. Using Vectorize at 1,024 dims would eat the 5 M stored-dimension allowance after about 4,900 vectors (5,000,000 / 1,024).
- KV is the wrong store for counters (1,000 writes/day, and 1 write per second per key).
- D1's 100,000 row writes/day is the budget to watch: about 5 writes per model-backed question (answer row, pending row, 2 counters, hit counter) means about 20,000 model-backed questions/day, far above the Gemini free quota.

### Gemini API (https://ai.google.dev/gemini-api/docs/..., no date shown on the pages, fetched 2026-11-18)

| Item | What the page says | URL |
|---|---|---|
| Rate limits | measured as RPM, input TPM, RPD; applied **per project, not per API key**; RPD resets at midnight Pacific time; **per-model free numbers are not on the page**, "viewed in Google AI Studio"; "Specified rate limits are not guaranteed" | /docs/rate-limits |
| Third-party number (UNVERIFIED) | one search result claimed about 20 requests/day for current Flash models and 500/day for Flash-Lite; the same results conflicted with each other. Do not rely on it; read your real RPD in AI Studio > rate limits before setting `GEO_DAILY_CAP` | web search 2026-11-18 (scriptbyai.com, tilnote.io), not official |
| Models | `gemini-3.5-flash` no longer in AI Studio, auto-routes to `gemini-3.6-flash`; `gemini-2.5-flash` routes to `gemini-3.5-flash-lite` on December 1, 2026; `gemini-3.5-flash-lite` stable, "No shutdown date announced" | /docs/deprecations |
| Free tier text generation | 3.6 Flash, 3.8 Flash, 3.5 Flash-Lite, 3.1 Flash-Lite, Gemma 4: input and output "Free of charge" | /docs/pricing |
| Context caching | implicit caching on by default for 2.5+ with a 4,096-token minimum on 3.6/3.8 Flash and 3.1 Pro; explicit caching "Not available" on the free tier; Gemini 4 models do not support explicit caching | /docs/caching, /docs/pricing |
| **Grounding with Google Search** | Free tier: "Not available" for 3.5 Flash-Lite and Gemma 4 (rows checked), "can be tested in Google AI Studio" only. Paid tier: 5,000 free search requests/month for Gemini 3+, then $14 per 1,000, daily cap 1,500. Using it needs a billing account | /docs/pricing, /docs/google-search |
| Data use (free tier) | "Unpaid Services": Google uses prompts and answers to improve products and human reviewers may read them; users must be 18+; services offered to users in the EEA, Switzerland and UK must use Paid Services only | /terms |

### Databases (for comparison only)

| Service | Free tier | URL | Page date |
|---|---|---|---|
| Supabase Free | 500 MB database, 5 GB egress, 2 active projects, **paused after 1 week of inactivity** ("We may pause applications on the Free Plan that exhibit low activity in a 7-day period"); pgvector available | https://supabase.com/pricing , https://supabase.com/docs/guides/platform/going-into-prod , https://supabase.com/docs/guides/database/extensions/pgvector | none / none / Updated Nov 16, 2026 |
| Turso Free | 100 databases, 5 GB, 500 M rows read and 10 M rows written per month; page banner says "Turso is joining Supabase" (future terms unclear) | https://turso.tech/pricing | none shown |
| Neon Free | 100 projects, 1 GB storage per project, 100 CU-hours per project, scale to zero after 5 minutes idle | https://neon.com/pricing | none shown |

Choice: **D1**. Same account, no extra sign-up, no pause, no egress cost, no key to leak (a binding, not a secret), and the Function already runs on Cloudflare so a query is a local hop. Supabase stays the plan for logins/saved parcels/PostGIS later (CLAUDE.md section 2), but its week-of-inactivity pause is a poor fit for a defence demo, and nothing in GEO needs PostGIS.

---

## 4. Proposed architecture (design only)

```
Browser
  |  HTTP cache (static data, immutable + ?v=build)         <- section 4.6
  |  IndexedDB: this visitor's own chat history only
  v
Pages Function /geo/ask  (Workers Free: 10 ms CPU, 100k req/day)
  1 same-origin, size, route() off-topic line, EEA block        (unchanged)
  2 key = sha256(CACHE_VERSION|SOURCE_VERSION|section|ctxClass|normQ)
  3 L1 Cache API (this data centre)   hit -> answer, ~20-60 ms
  4 L2 D1 `answers` exact key         hit -> answer, ~30-100 ms, also fills L1
  5 embed question (Workers AI bge-m3, same call retrieval already makes)
  6 L3 semantic: scan cached embeddings in isolate memory (<=2,000 x 128 int8)
        cosine >= T and same entities/numbers/section/risk flag -> answer
  7 coalesce:  in-isolate Map<key, Promise>  ->  D1 `INSERT OR IGNORE` lock row
        loser polls D1 (every 400 ms, max 8 s) and replays the winner's answer
  8 quota (D1 atomic UPDATE), retrieval, Gemini stream (fallback chain), finish()
  9 write answer to D1 + Cache API via ctx.waitUntil, release lock
D1 tables: answers, locks, counters, feedback
```

### 4.1 Exact cache
- Key = SHA-256 of `CACHE_VERSION | SOURCE_VERSION | section | ctxClass | normalisedQuestion`.
- `normalisedQuestion`: the existing `normalise()` (`guard.ts:16`) plus: strip all punctuation, drop a short stop-word list (for example `je, li, se, da, u, na, i, za, mi, me`; words that change meaning such as `ne`, `nije`, `bez` stay), then the existing lexical stemmer from `lexical.ts` per token, **tokens sorted**. "Kako se sadi maslina?" and "maslina, kako da je sadim" then collide. Sorting loses word order, which is acceptable because the semantic layer and entity guard below catch the dangerous cases.
- `ctxClass`: only `crop` and `municipality` from the page context (not `score`/`factors`, which change per cell). Questions that really depend on the visible score ("zašto je ovo mjesto dobilo 72?") must bypass the cache: detect with the existing `methodQuestion()` plus a flag when `context.score` is present.
- Only `kind: "answer"` and `"general"` are stored. Never fixed lines (`offtopic`, `nodata`, `limit`...). Never a conversation with history (as today, `handler.ts:241`).
- TTL 30 days in D1; 24 h in Cache API.

### 4.2 Semantic cache with Bosnian handling
- Embedding: reuse `embedQuery` (`handler.ts:161`). It is already needed for retrieval, so the semantic lookup adds no Workers AI call. bge-m3 is multilingual and was already evaluated on 56 Bosnian questions in this repo (`backend/README.md`), so no new embedding model is needed.
- Store per answered question: `emb` = the same 128-dim PCA int8 vector the index uses (`retrieval.ts` has the projection). Load all rows once per isolate and refresh every 60 s (one D1 read of at most about 2,000 rows).
- Match rule (all must hold): cosine >= T, same `section`, same `risky` flag (`riskyQuestion`, doses/prices/laws must never be answered from a near neighbour), same set of **named entities** (crop names, municipality names, numbers). Reason: embeddings put "jabuka" and "kruška" questions very close, and a wrong crop in a cached answer is the worst failure. Entity lists already exist in the crop/municipality config; the stemmer folds Bosnian/Croatian/Serbian variants (ijekavian/ekavian, `lexical.py`).
- Threshold T: **provisional 0.92 on the raw-ish 128-dim cosine, not measured.** Calibrate on `backend/evals/retrieval_set.jsonl` (56 labelled questions, 13 spelling variants) plus a hand-made list of 40 paraphrase pairs and 40 near-miss pairs (different crop, different number). Pick the T with zero false hits on the near-miss set; accept a lower hit rate. Until then ship semantic cache in log-only mode (writes "would have hit" to D1 `feedback`, serves nothing).
- Serve a semantic hit with the original answer text unchanged, with a small "odgovor na slično pitanje" marker the panel can show. Do not rewrite it.

### 4.3 Coalescing identical in-flight questions
- Level 1, same isolate: `Map<key, Promise<Final>>`. First request runs the model; the others await the same promise and get the final answer (they type it out; they do not share partial deltas, which keeps the SSE code simple). Remove the entry in `finally`.
- Level 2, across isolates and data centres: D1 `INSERT OR IGNORE INTO locks(key, owner, started_at)`. `meta.changes == 1` means "I am the winner". Losers poll `SELECT answer_json FROM answers WHERE key=?` every 400 ms for at most 8 s (about 20 reads each, trivial against 5 M rows/day), then fall back to calling Gemini themselves. Stale locks older than 20 s are ignored. This avoids a Durable Object Worker (which would also be free but is a second deploy unit, see section 3).
- Winner writes the answer with `ctx.waitUntil` so it survives the browser closing, and passes an `AbortSignal` only if nobody else is waiting.

### 4.4 Rate limits and quotas
- Move all counters to D1: `UPDATE counters SET n = n + 1 WHERE key = ? RETURNING n` (atomic). Fixes the read-then-write race and the KV 1,000 writes/day wall (`limits.ts:140`). Keep the per-IP hash (IP+day) and the memory burst brake as is.
- Order: cache layers first (cost nothing in quota), then lock, then quota, then Gemini. Today the quota is checked after retrieval; keep that, but cache hits must stay quota-free (already true, `handler.ts:246`).
- Keep one Cloudflare rate-limiting rule on `/geo/ask` (the free plan allows one; stated in `web/functions/README.md`, **not re-verified by me today**).
- Gemini model fallback chain, because limits are per model: `GEMINI_MODEL` list, e.g. `gemini-3.6-flash` then `gemini-3.5-flash-lite`; on 429 per-minute try the next before showing "zauzet". Exact free RPM/RPD per model must be read in AI Studio.

### 4.5 Streaming, errors, labelling
- Streaming stays (SSE, hold back the first characters). Cache hits stream as one `done` event and the client types them out (`geo-chat.ts:362`), which already looks like streaming.
- Pass the request `signal` to the provider so an abandoned question stops costing quota when nobody is waiting on it.
- Honest labelling (already built, keep and extend): `kind: "answer"` = from our sources with `[n]`; `kind: "general"` = own knowledge, badge "opšte znanje" and the note at `prompt.ts:13`; add `fromCache: "exact" | "similar"` to the payload so the panel can say "odgovor iz arhive" for a similar-question hit. A cached `general` answer stays `general`.
- If a web lookup is ever added (section 7), it needs its own label, `kind: "web"`, with the page URL as the source and the sentence "Ovo je iz javnog web izvora, nije provjereno."

### 4.6 Invalidation when sources change
- `SOURCE_VERSION` = the `built` field already in the `index.bin` header (`retrieval.ts` Header `built`) combined with a hash of `prompt.ts` text. Part of every cache key, so a new index or prompt makes all old rows unreachable immediately; a nightly-or-lazy `DELETE FROM answers WHERE source_version <> ?` frees the space. `CACHE_VERSION` (`handler.ts:75`) stays for manual bumps.
- Owner override: a `curated=1` row type for answers the owner or an agronomist approved (survives source changes only if the owner re-approves). A `feedback` "netačno" action deletes the row and its semantic neighbours within the isolate refresh window.
- "Memory that improves over time": count `hits` and `last_hit`; show the top 20 unanswered/"general" questions to the owner as a to-do list for new source documents. That is the real improvement loop; it does not train anything.

### 4.7 Browser-side copy of the big data
The prepared layers (165 MB, 527 files) are static, so the CDN is already the right "backend" for them: free, unlimited requests, no CPU limit. Moving them behind a DB or Functions would spend the 100,000 requests/day and the 10 ms CPU limit for no gain, so I recommend against it.
- Today every visit revalidates each file because Pages defaults to `max-age=0, must-revalidate` (section 3). Add to `web/public/_headers` (detach the default first, as the `_headers` page warns):
  ```
  /assets/*
    ! Cache-Control
    Cache-Control: public, max-age=31536000, immutable
  /data/*
    ! Cache-Control
    Cache-Control: public, max-age=31536000, immutable
  /geo/*
    ! Cache-Control
    Cache-Control: public, max-age=31536000, immutable
  ```
  and make every data fetch use a build-stamped URL, e.g. `/data/x.json?v=<build hash>` (one helper, injected by Vite `define`). Without the version parameter the immutable rule would serve stale data after a redeploy, so the two changes ship together. Check first that Vite's hashed bundles really sit in `/assets/` in the current build (not verified).
- Service worker / Cache Storage: not needed, the HTTP cache does the same job with no new code. Add one only if offline use at the defence becomes a requirement (the deploy guide already plans a screen recording as the offline backup).
- IndexedDB: only for the visitor's own things (chat history exists in `src/agent/history.ts`; saved parcels later) and, if profiling shows decode time is the bottleneck, parsed typed arrays of the largest `.bin.gz` files. Measure before adding.

### 4.8 What happens at 100 simultaneous users on free limits

| Scenario | Today | With this design |
|---|---|---|
| 100 identical questions, nobody asked it before | up to 100 Gemini calls, site cap 300 used up by a third, Gemini 429s for some, counters overshoot | 1 Gemini call, 99 wait up to a few seconds on the D1 lock, then the same answer; about 5 D1 writes |
| 100 identical questions, asked before today | hits only in data centres that cached it; others call Gemini | all hit D1 or Cache API, 0 Gemini calls, 30-100 ms |
| 100 different questions in one minute | Gemini per-minute limit (unpublished) decides; "zauzet" for the rest | same bound by Gemini; the fallback model absorbs part; the rest get "GEO je trenutno zatrpan pitanjima. Pokušajte ponovo za minut." (`handler.ts:63`) |
| 100 users load pages | static, free, unlimited | same, and repeat visits skip revalidation |
| 100 users open the panel | 100 `/geo/health` Function calls | same (cheap); can be answered from Cache API for 60 s |

Where it breaks first, in order: (1) Gemini free RPM/RPD (unpublished, per project, shared by every visitor); (2) Workers Free 100,000 requests/day only at about 20,000+ active visitors a day (each visit may cost a few Function calls); (3) D1 100,000 writes/day at about 20,000 model-backed questions/day; (4) 10 ms CPU per request, which streaming and index parsing may exceed (see risks). Graceful messages already exist for (1); add equivalent ones for D1 errors ("odgovori iz arhive trenutno nisu dostupni", then fall through to a plain model call).

---

## 5. Implementation order (smallest safe steps first)

0. **Measure, no code change.** (a) In AI Studio read the real RPM/RPD of the model GEO uses and set `GEO_DAILY_CAP` below it (`web/functions/README.md` already says this). (b) After deploy, `GET /geo/health`: confirm `retrieval` is `hybrid` (is the `AI` binding on?). (c) Time three asks with `curl -w "%{time_starttransfer} %{time_total}"` (cold, warm, repeated) and with browser DevTools; add a `Server-Timing` header (retrieval ms, embed ms, model first-token ms) in `handler.ts`. This tells whether the "slow" is the model, a cold index, or the old local backend.
1. **Model name and fallback** (`web/functions/README.md`, env `GEMINI_MODEL`, `gemini.ts:7`, `provider.ts:275`): set an explicit model that AI Studio lists with free quota (today `gemini-3.5-flash` silently routes to 3.6 Flash); add a comma-separated fallback list tried on 429 per-minute.
2. **Abort signal and output cap**: pass `signal` to `provider.stream` (`handler.ts:313`); pass `maxTokens` explicitly (about 400 for normal, 700 for method answers).
3. **Better exact key** (`guard.ts:16`, `handler.ts:241-243`): punctuation, stop words, stems, sorted tokens; context class limited to crop + municipality; bypass for score-dependent questions. Add vitest cases to `server.test.ts` (it already stubs `cache`).
4. **In-isolate coalescing** (`handler.ts` before `:313`): `Map<key, Promise<Final>>`, tests with two concurrent asks and one fetch call.
5. **D1 counters** (`limits.ts`, new `d1Counter`, binding `GEO_DB`, new `web/functions/geo/schema.sql`): `wrangler d1 create`, bind in the Pages project, atomic UPDATE. Keep memory fallback (`limits.ts:236`) so a D1 outage never lifts the caps.
6. **D1 answers + lock** (new `src/agent/server/answers.ts`): exact L2 cache, `INSERT OR IGNORE` lock, polling replay, `SOURCE_VERSION` in the key, lazy purge. Behind an env flag `GEO_DB` present or absent, so the site still works without it.
7. **Semantic cache in log-only mode**, then calibrate T on the eval sets, then switch on (`answers.ts`, `handler.ts` after `:258` where `qvec` exists). Needs the `AI` binding.
8. **Browser cache headers and `?v=` data URLs** (`web/public/_headers`, one fetch helper in `web/src/`): ship together; verify with DevTools that a second visit shows 0 network bytes for data files.
9. **Panel labels** (`web/src/site/geo-chat.ts`, `KIND_LABEL`): "odgovor iz arhive" for `fromCache`.
10. **Owner tools** (later): list of top "general" questions, curated answers, "netačno" feedback.
11. Optional: free keyless lookup tool (section 7).

Steps 0-4 need no new infrastructure. D1 appears at step 5, one binding in the Pages dashboard.

---

## 6. Risks

- **Gemini free quota is the real ceiling and it is unpublished.** If the true RPD for the routed model is small (one unofficial source said about 20/day, unverified), even a perfect cache only helps repeated questions; distinct questions stop at that number. Mitigate: fallback chain, cache, honest "dnevni limit" message, and read the number in AI Studio (step 0).
- **Free tier data terms.** Prompts and answers may be used by Google and read by reviewers (Gemini terms, "Unpaid Services"); the privacy page and the panel note must keep saying so (already in the README). A shared D1 answer store keeps visitor questions: store only the masked question (`maskPersonal` already runs, `handler.ts:221`), never IP or context beyond crop/municipality, and say so on `privatnost.html`.
- **EEA/UK/CH block** stays as long as the free tier is used (Gemini terms).
- **Cache poisoning / wrong answer served to many.** One bad model answer becomes 100 bad answers. Hence: only cache answers that passed `finish()` (`handler.ts:286-305`), never `limit/down` kinds, owner "netačno" button, 30-day TTL, and semantic cache off until calibrated.
- **Semantic near-miss errors** (jabuka vs kruška, 5 vs 50 m). Entity and number guard plus log-only phase (section 4.2).
- **CPU limit.** 10 ms per request on Workers Free (section 3). Retrieval measured at 5.5 ms on a laptop and the SSE re-emit loop, JSON parse of the 3000-char context and SHA-256 add CPU; a semantic scan of 2,000 x 128 adds under 1 ms ESTIMATE. Not measured on Cloudflare. If production logs show `exceededCpu`, drop the dense channel or the semantic scan first.
- **D1 concurrency.** One D1 database processes queries one at a time (D1 limits page); at about 1 ms per query that is fine for this load. Polling losers add reads, not writes.
- **Counters failing open.** Already guarded by the memory fallback (`limits.ts:234-237`); keep it.
- **Cache API is per data centre** and may "disappear at any time" (Pages serving page); treat it as a speed layer, not as the source of truth. D1 is the truth.
- **Stale static data** if `immutable` is shipped without the `?v=` parameter (section 4.7). Ship together or not at all.
- **Docs drift.** Cloudflare limits changed within weeks in the pages I read (dates in section 3). Re-check before launch.
- **Model deprecations.** `gemini-2.5-flash` routes to `gemini-3.5-flash-lite` on 2026-12-01 (Gemini deprecations page), which is just before the planned freeze around 2026-12-04 in `design/deploy-guide.md`; pin the model before then.

---

## 7. What cannot be done for free

- **Gemini grounding with Google Search through the API.** The free tier says "Not available" for the models checked; the paid tier has 5,000 free search requests per month but needs a billing account, and past that it is $14 per 1,000. A card-backed plan can charge, which breaks the rule. Do not enable it.
- **Claude as the model.** No free tier (stated in `web/functions/README.md`; I did not re-check Anthropic's pricing page today).
- **Real heavy server-side GIS compute on Cloudflare.** Workers Free gives 10 ms CPU per request; the 100 m raster analysis cannot run there. It stays precomputed (Python in `data-prep/`) and served as static files, which is also faster.
- **Guaranteed, published Gemini capacity.** Google publishes no fixed free numbers and says limits are not guaranteed; there is no free way to buy certainty. A paid tier would also lift the EEA block, but it is outside this brief.
- **Global strongly consistent cache without a Worker.** The Cache API is per data centre; global consistency needs D1 (free, used here) or a Durable Object Worker (free but a second deployment). Cross-region D1 reads are not guaranteed to be single-digit milliseconds from Montenegro; not measured.
- **A free, keyless, licence-clear general web search.** I did not find or verify one. A narrow alternative is a server-side allow-list lookup against a few free keyless public APIs (for example Wikipedia/Wikidata for definitions); I did not open their terms today, so check usage terms and write them into `privatnost.html` before building it. Answers from it must carry the `kind: "web"` label from section 4.5.
- **Free Supabase that never sleeps.** Free projects pause after about a week of inactivity (section 3). Acceptable for experiments, risky for a live demo.
- **Anything with a guaranteed uptime** for the free Cloudflare plan: over 100,000 Function requests/day the Functions return Error 1027 while static pages keep working (Workers limits page).
