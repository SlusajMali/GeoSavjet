# Cloudflare Pages Functions

Production server code. The Pages project builds `web/` (output `dist`, functions folder `functions`), so functions
deploy with the site. Logic lives in `web/src/`; the route files only pass the request and env.

| route file | serves |
|---|---|
| `pvgis/[[path]].ts` | PVGIS solar data |
| `geo/[[path]].ts` | GEO Savjetnik (every page) |
| `kupalista/[[path]].ts`, `hidro/[[path]].ts` | official water data (Voda page) |

## `pvgis/`: solar proxy

PVGIS sends no CORS header. Serves `/pvgis/<endpoint>`; `vite.config.ts` proxies the same path in dev and preview.

- Endpoints: `PVcalc`, `seriescalc`, `MRcalc`. Others get 404. Query string max 600 characters (414 above).
- Edge cache 24 h for successful answers (Cache API).
- Same origin only: needs our `Origin` or `Referer` (localhost allowed), else 403. Headers can be spoofed, so the rate
  limit is the real wall.
- Soft limit: 20 upstream calls per IP per minute (Cache API counter, per data centre), then 429 with `retry-after: 60`.
  Cache hits are free.
- No secret.

**Deploy step:** the free plan allows one WAF rate limiting rule. Security > WAF > Rate limiting rules: expression
`(http.request.uri.path starts_with "/pvgis/")`, 30 requests per minute per IP, Block for 1 minute. If the `/geo/ask`
rule already uses the slot, widen that rule's expression instead.

**Check after first deploy** (untested outside Cloudflare):
`/pvgis/PVcalc?lat=42.44&lon=19.26&peakpower=1&loss=14&angle=35&aspect=0&outputformat=json`.

## `geo/`: GEO Savjetnik

Serves `GET /geo/health` and `POST /geo/ask` for `src/site/geo-chat.ts`. Logic: `src/agent/server/handler.ts`
(tests: `server.test.ts`). The local FastAPI backend is in [backend/README.md](../../backend/README.md).

### Retrieval

- Static files: `public/geo/index.bin` (chunks, BM25, synonyms; about 4.9 MiB) and `public/geo/vectors.bin` (bge-m3, 128
  dimensions, int8; about 1.2 MiB), exported by `backend/scripts/export_web_index.py`.
- BM25 always. The dense channel runs only with a Workers AI binding named `AI` (query embeddings, `@cf/baai/bge-m3`).
- Measured doc recall@5 on the eval set: BM25 0.80; with 128 dense dimensions 0.875 (shipped, about 5.5 ms CPU). 1024
  dimensions gave 0.90 but about 17 ms, over the free Worker's 10 ms CPU budget.
- No cross-encoder here. The model must answer `NEMA_PODATKA` when the excerpts lack the answer.
- `EVIDENCE` floors in `retrieval.ts` are provisional. Workers AI bge-m3 vectors are assumed to match Ollama's; check
  recall once with the binding on.

### Model and routing

- **Model:** Gemini over REST, streamed as SSE. `GEMINI_MODELS` is a comma-separated chain, default
  `gemini-3.5-flash-lite,gemini-3.6-flash`. The next model is tried on 429, 503, or 10 s of silence, if nothing was sent
  yet. When all fail: "zauzet" or the daily-limit message. A single `GEMINI_MODEL` works as a one-model chain.
  `gemini-3.5-flash` is not used: Google routes it silently to 3.6 Flash.
- **Off-topic:** a keyword router returns a fixed line before any model call. The model answers `VAN_TEME` for other
  off-topic questions; the server swaps in the same line.
- **Sourced answers** cite `[n]` markers.
- **General knowledge:** when sources do not cover a site topic, the model answers from general knowledge and starts with
  `OPSTE_ZNANJE`. The server strips it and returns `kind: "general"`. The panel shows "opšte znanje modela, nije iz naših
  izvora" (`KIND_LABEL.general`) and a note to check with an expert. An answer with no source marker counts the same.
- **Guard:** a general answer with a dose, price or legal article that neither sources nor page hold (`doseOrPriceNumbers`
  in `guard.ts`) becomes `NEMA_PODATKA`. That fixed "not guessing" line also covers doses, products, prices, laws and
  support amounts the sources lack.
- The last 4 turns go with each question. Output is capped at 400 tokens (700 for questions about the tools). The call
  is aborted when the visitor leaves and nobody else waits for it.

### Web lookup (Wikipedia)

`src/agent/server/web.ts`. When retrieval finds no strong evidence for an on-topic question (not dose, price, law or
method questions; `GEO_WEB=0` disables), the server queries the MediaWiki Action API, one wiki at a time (`bs`, `hr`,
`sr`, `sh`, `en`), until a page shares a word with the question.

- One 3 s deadline for the lookup. Errors or timeouts mean no web sources.
- At most 2 intro extracts (500 characters) go to the model as `WEB` sources. The panel shows "izvor s weba: <title>"
  with a link.
- Only the masked question is sent, with a descriptive User-Agent and no IP or cookie. Add a real contact once the site has one.
- Cache API: 7 days (empty result 1 day; errors not cached). `web1` in the D1 archive key retires older archived answers.
- Licence CC BY-SA 4.0: title and link shown with each extract. Check the Wikimedia User-Agent policy and API etiquette
  before launch. Google Search grounding is not used (not free).

### Cache and limits

- **Exact cache:** Cache API, 24 h. Key: section, crop, municipality and the normalised question (`cacheText` in
  `guard.ts`: lower case, no punctuation, diacritics or filler words, tokens sorted). Word order is kept. Questions that
  depend on the visible score or factors are never cached. Hits are marked `fromCache` ("odgovor iz arhive").
- Identical questions arriving during the first answer share one model call (per isolate).
- `Server-Timing` on `/geo/ask`: `total`, `retrieval`, `embed` (with `AI`), `ttft`. Streams send `ttft` in
  `{type:"timing"}` before `done`.
- Same origin only (403 otherwise). Body limit 12 kB, question limit 500 characters, e-mails and phone numbers masked.

### Secret: `GEMINI_API_KEY`

Never in code, build output or git.

- **Local:** `GEMINI_API_KEY=...` in `web/.dev.vars` (git-ignored). From `web/`: `npm run build`, then
  `npx wrangler pages dev dist`.
- **Production:** `npx wrangler pages secret put GEMINI_API_KEY --project-name geosavjet`, or Pages > Settings > Variables
  and Secrets. **A new or changed secret applies only after the next deploy.**
- Without it the function answers `{kind: "nokey"}` and the panel says "GEO još nije uključen".
- `npm run dev` (Vite) has no functions: the panel shows "GEO se trenutno ne javlja" unless `VITE_GEO_URL` points at the
  local FastAPI backend.

**Check after first deploy:** `curl https://<site>/geo/health` should show `"key":true`. Then ask one farming question and
one off-topic question.

### Gemini free tier

- Limits are low, unpublished and change. Check the chosen model's per-minute and per-day limits in Google AI Studio and
  keep `GEO_DAILY_CAP` below them.
- Google uses free-tier prompts and answers to improve its products, and reviewers may read them. The privacy page must
  say so. The panel asks visitors not to type personal data.
- EU/EEA, UK and Switzerland visitors get a "not available" state. `GEO_ALLOW_EEA=1` lifts this, on a paid tier only.
  Users must be 18+ under the API terms.

### Optional provider: Claude

Gemini is the default. Set these in Pages (or `web/.dev.vars`) to switch:

| variable | meaning |
|---|---|
| `GEO_PROVIDER=anthropic` | use Claude (`gemini` or unset = Gemini) |
| `ANTHROPIC_API_KEY` | secret: key from the Anthropic console |
| `ANTHROPIC_MODEL` | optional, default `claude-haiku-5-5` |

- No free tier: each question costs a small amount with Haiku. Set a monthly spend limit in the Anthropic console.
- Same quotas, router, prompt and sentinels. The EEA block does not apply. Anthropic's 429 and 529 show "zauzet"; a wrong
  key shows "nije uključen".
- Code: `src/agent/server/anthropic.ts`, selected in `src/agent/server/provider.ts`.

### Quotas

| variable | default | meaning |
|---|---|---|
| `GEO_PER_IP_PER_HOUR` | 20 | model questions per visitor per clock hour |
| `GEO_PER_IP_PER_MIN` | 6 | burst brake per visitor (one isolate's memory) |
| `GEO_DAILY_CAP` | 300 | model calls for the whole site per UTC day |

- Only questions that reach the model count. Counters increment first and compare the returned value with the cap, so
  simultaneous requests cannot both take the last slot.
- Visitors are counted by HMAC-SHA-256 of IP + day, keyed with the secret `GEO_IP_SALT` (generate with
  `node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"`). The IP itself is never stored.
- **Without `GEO_IP_SALT`** no IP-derived value is kept, so the per-visitor and per-minute limits are off. Only
  `GEO_DAILY_CAP` protects the quota. Set the salt before launch.

Counter storage, best first:

0. D1 bound as `GEO_DB` (below): atomic, shared by all locations.
1. KV bound as `GEO_KV`: free plan 1k writes a day, about 500 model questions (each counts two writes). Eventually
   consistent.
2. No binding: Workers Cache API, per data centre. Writes may be ignored on `*.pages.dev`; use a custom domain.
3. Tests: memory of one isolate.

For a hard wall, add a rate limiting rule on `/geo/ask` (the free slot is shared; see the `pvgis` note).

### D1 (optional binding `GEO_DB`)

Without it nothing changes. Code: `src/agent/server/answers.ts`, `limits.ts`. Schema: `functions/geo/schema.sql`.

- **Counters:** one atomic `INSERT ... ON CONFLICT DO UPDATE ... RETURNING`. If D1 fails, counting falls back to isolate
  memory, so an outage never lifts a cap.
- **Answer archive:** key = SHA-256 of `CACHE_VERSION | SOURCE_VERSION | section | crop | municipality | normalised question`.
  `SOURCE_VERSION` is the `built` date of `index.bin` plus a hash of the system prompts, so a new index or prompt makes older
  rows unreachable. Older rows are purged once 2 days old. Only `answer` and `general` results are stored (30-day TTL).
  Fixed lines and `limit`/`down`/`busy` are not. Never stored: IP, visitor hash, page context.
- **Lock:** `INSERT OR IGNORE INTO locks`. The winner calls the model; others poll the archive every 400 ms for up to 40 s
  (`WAIT_MAX_MS`) and replay the answer with no quota cost. Locks older than 45 s (`LOCK_STALE_MS`) are ignored. If the holder
  ends without an answer, the waiter calls the model itself.
- **Semantic log (log only):** with `AI` bound, each missed question's 128-dimension bge-m3 vector is compared with the
  closest archived question in the same section. Pairs at 0.80 or above go to table `semantic_log`. **Nothing is served
  from it yet.** Read it with `npx wrangler d1 execute geosavjet-geo --remote --command "SELECT * FROM semantic_log ORDER BY similarity DESC LIMIT 50"`.
  Threshold test: `GEO_EVAL=1 npx vitest run src/agent/server/semantic.eval.test.ts` (needs `ollama pull bge-m3`). The guard
  does not catch "mraz" vs "suša" at 0.86, so keep the margin above `SEMANTIC_THRESHOLD` (0.92).
- **Free limits:** 5 million rows read and 100,000 written a day. A miss costs about 6 writes, a hit none.

**Setup:**

1. Create database `geosavjet-geo` (region EEUR).
2. Apply the schema (safe to rerun after changes):
   `npx wrangler d1 execute geosavjet-geo --remote --file=functions/geo/schema.sql`
3. Pages > Settings > Bindings > D1 database: variable `GEO_DB`, database `geosavjet-geo`. Redeploy.
4. Check: ask the same question twice; the second answer says "odgovor iz arhive". Rows:
   `npx wrangler d1 execute geosavjet-geo --remote --command "SELECT question, created FROM answers"`.

Do not commit a `wrangler.toml` with `pages_build_output_dir`: Pages would take bindings from that file, not the dashboard.

**Local run** (SQLite in `web/.wrangler/`, git-ignored). Create a temporary `web/wrangler.toml`, delete it afterwards:

```
name = "geosavjet-local"
pages_build_output_dir = "dist"
compatibility_date = "2026-11-01"

[[d1_databases]]
binding = "GEO_DB"
database_name = "geosavjet-geo"
database_id = "00000000-0000-0000-0000-000000000000"
```

```
cd web; npm run build
npx wrangler d1 execute geosavjet-geo --local --file=functions/geo/schema.sql
npx wrangler pages dev dist --port 8788
```

## `kupalista/` and `hidro/`: water data

Thin wrappers around `src/analysis/waterproxy.ts` (tests: `waterproxy.test.ts`). The partners (JP Morsko dobro, ZHMS)
agreed to their data being shown through our server. No key. GET only, same origin, query string max 120 characters.

- `GET /kupalista/calendar?godina=Y`, `/kupalista/round?godina=Y&rb=N` (rb 1-20, or `-Y` for the season class),
  `/kupalista/beach?godina=Y&id=N`: upstream monitoring.morskodobro.me, one session cookie `lang=me`, form POST. Edge cache:
  6 h from 15 May to 20 October, 7 days outside the season, 30 days for past years.
- `GET /hidro/series?s=10XXXX10`: one ZHMS station, last 7 days of level and temperature. Edge cache 30 min. ZHMS sends an
  incomplete TLS chain (Let's Encrypt "YE2" intermediate missing); if the runtime refuses it, `{ok:false, why:"tls"}`.
- Responses: `{ok:true, fetched, data}` or `{ok:false, why}`. When a proxy fails, and always in `npm run dev`, the page uses
  the snapshots `public/data/water/bathing*.json` and `hydro_live.json` (scripts 18 and 19) and says so.

**Check after first deploy** (untested outside Cloudflare): `/kupalista/calendar?godina=2026` and `/hidro/series?s=10PDGR10`.
