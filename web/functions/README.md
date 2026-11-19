# Cloudflare Pages Functions

`pvgis/[[path]].ts` serves `/pvgis/<endpoint>` in production, because PVGIS sends no CORS header and the browser cannot call it directly.
In dev and `vite preview` the same path is handled by the proxy in `vite.config.ts`, so `src/site/solarni/api.ts` always calls `/pvgis/...`.

- Allowed endpoints: `PVcalc`, `seriescalc`, `MRcalc`. Anything else gives 404.
- Query string limit: 600 characters (414 above that).
- Edge cache: 24 hours for successful answers (Cloudflare Cache API).
- CORS: same origin only. Other origins get 403.
- Same-site check: a request needs our own `Origin` or `Referer` (localhost is allowed for dev), otherwise 403. curl without a Referer is rejected. This can be spoofed, so the rate limit is the real wall.
- Soft rate limit in the function: 20 upstream calls per IP and minute (counter in the Cache API, per data centre), then 429 with `retry-after: 60`. Cache hits are free.
- Deploy step, free Cloudflare rate limiting rule (the free plan has one rule): Security, WAF, Rate limiting rules, create a rule with expression `(http.request.uri.path starts_with "/pvgis/")`, 30 requests per 1 minute per IP, action Block for 1 minute. If the GEO rule on `/geo/ask` already uses the free slot, widen that rule's expression instead of adding a second one.
- Needs no secret and no key. Deployed automatically with the site when the Pages project builds `web/` (output `dist`, functions folder `functions`).
- Untested outside Cloudflare: check it once after the first deploy with `/pvgis/PVcalc?lat=42.44&lon=19.26&peakpower=1&loss=14&angle=35&aspect=0&outputformat=json`.

## `geo/[[path]].ts`: GEO Savjetnik (retrieval + Gemini)

Serves `GET /geo/health` and `POST /geo/ask` for the GEO panel on every page (`src/site/geo-chat.ts`). The logic lives in
`src/agent/server/handler.ts` (tested by `src/agent/server/server.test.ts`); this file only passes Cloudflare's request and env.

- **Retrieval**: the static files `public/geo/index.bin` (chunks, BM25, synonym groups; about 4.9 MiB) and `public/geo/vectors.bin`
  (bge-m3 vectors reduced to 128 dimensions, int8; about 1.2 MiB), built by `backend/scripts/export_web_index.py`. BM25 always;
  the dense channel only when a Workers AI binding named `AI` exists (query embeddings with `@cf/baai/bge-m3`).
- **Model**: Gemini over REST, streamed back to the browser as SSE. The model is explicit: `GEMINI_MODELS` is a comma-separated
  chain, default `gemini-3.5-flash-lite,gemini-3.6-flash` (the fast lite model first, the slower 3.6 Flash as fallback; both are listed by the models endpoint for the owner's key, 2026-11-18;
  `gemini-3.5-flash` is no longer used because Google routes it silently to 3.6 Flash). Free-tier quotas are per model, so when a
  model answers 429 (per minute or per day) or 503 (high demand), or stays silent for 10 s, and nothing has been sent yet, the next model in the chain is tried; only when all
  are out does the visitor see "zauzet" or the daily limit. A single `GEMINI_MODEL` still works as a one-model chain.
  Optional: Anthropic Claude (see "Optional provider: Claude" below).
- **Free web lookup (Wikipedia)**: `src/agent/server/web.ts`. When retrieval finds no strong evidence for an on-topic question (not for
  dose, price or law questions, not for method questions, `GEO_WEB=0` turns it off), the server asks the MediaWiki Action API, one wiki at
  a time (`bs`, `hr`, `sr`, `sh`, `en`), until one has a page that shares a word with the question; one deadline of 3 s for the whole
  lookup, any error or timeout gives an empty list and GEO answers without it. At most 2 intro extracts (500 characters) go to the model
  as `WEB` sources; the panel shows them as "izvor s weba: <naslov>" with a link, apart from "opšte znanje modela" and our own sources, and
  the answer carries a note. Only the masked question text is sent to Wikipedia, with a descriptive User-Agent and no IP or cookie. Results
  are kept in the Cache API (edge, 7 days; an empty result 1 day; errors are not cached) and `web1` is part of the D1 archive key, so a change
  of the lookup makes older archived answers unreachable. No key and no cost. Terms (not re-opened in the session that built this, check them
  before launch): Wikimedia User-Agent policy https://foundation.wikimedia.org/wiki/Policy:Wikimedia_Foundation_User-Agent_Policy
  (descriptive User-Agent; contact details are recommended, add a real contact once the site has one), API etiquette
  https://www.mediawiki.org/wiki/API:Etiquette (serial requests), text licence CC BY-SA 4.0 https://creativecommons.org/licenses/by-sa/4.0/
  (we show title and link with every extract). Google Search grounding is not used because it is not free.
- **Off-topic**: a keyword router answers with one fixed line before any model call; the model answers `VAN_TEME` for anything outside
  the site's topics and the server swaps it for the same fixed line.
- **On-topic answers**: from the retrieved sources with `[n]` markers when they cover the question. When they do not, the model answers
  from the model's general knowledge, only on the site's topics (agriculture, land, solar, water, business location in Montenegro,
  how the site works), and starts with `OPSTE_ZNANJE`; the server strips the marker and returns `kind: "general"`. The panel shows the
  badge "opšte znanje modela, nije iz naših izvora" (`KIND_LABEL.general`) and a note to check with an expert. An answer with no
  source marker at all is treated the same way. Google Search grounding is not used (not free). A general answer that contains a
  dose, a price or a legal article which neither the sources nor the page hold (`doseOrPriceNumbers` in `guard.ts`) is replaced by the
  fixed `NEMA_PODATKA` line, so nothing like that is ever invented. `NEMA_PODATKA` (a fixed, friendly "not guessing" line) is kept only for doses and
  products, prices, laws and support amounts that the sources do not hold. The last 4 turns of the conversation go with each question.
- **Visitors from the EU, EEA, UK and Switzerland** get a polite "not available" state: the Gemini API terms allow only paid services
  for them. Set `GEO_ALLOW_EEA=1` only after switching the project to a paid tier.
- **Speed and cost**: the model call is capped at 400 output tokens (700 for questions about how the tools work) and is aborted
  when the visitor leaves and nobody else waits for the same answer. The exact answer cache (Cache API, 24 h) is keyed on
  section, crop, municipality and the question folded to lower case without punctuation, diacritics or filler words, tokens sorted
  (`cacheText` in `guard.ts`); questions that depend on the visible score or factors are never cached. Identical questions that
  arrive while the first is still being answered share one model call (per isolate). A cached answer is marked `fromCache` and the
  panel labels it "odgovor iz arhive". Every `/geo/ask` response carries a `Server-Timing` header (`total`, `retrieval` = index load + search, `embed` when Workers AI is bound, `ttft` = model first token for JSON answers); a streamed answer sends `ttft` in a `{type:"timing"}` event just before `done`.
- **Same origin only** (other origins get 403), body limit 12 kB, question limit 500 characters, e-mails and phone numbers masked.

### Secret: the Gemini key

The key never goes into the code, the build or git.

- **Local** (`npx wrangler pages dev`): put `GEMINI_API_KEY=...` in `web/.dev.vars` (git-ignored). Wrangler reads it automatically.
  Run `npm run build`, then `npx wrangler pages dev dist` from `web/` (wrangler is fetched by npx, it is not a project dependency).
- **Production**: `npx wrangler pages secret put GEMINI_API_KEY --project-name geosavjet` (or Pages project > Settings > Variables and
  Secrets). **A new or changed secret takes effect only after the next deploy**: redeploy once after setting it.
- Without a key the function answers `{kind: "nokey"}` and the panel says "GEO još nije uključen", the rest of the site works.
- `npm run dev` (Vite) has no functions: the panel shows "GEO se trenutno ne javlja" unless `VITE_GEO_URL` points at the local
  FastAPI backend (`backend/README.md`), which answers the same `/ask` and `/health`.

### Optional provider: Claude (Anthropic)

Gemini stays the default. To switch GEO to Claude, set these on the Pages project (or in `web/.dev.vars` locally):

| variable | meaning |
|---|---|
| `GEO_PROVIDER=anthropic` | use Claude instead of Gemini (`gemini` or unset = Gemini) |
| `ANTHROPIC_API_KEY` | secret: an API key from console.anthropic.com |
| `ANTHROPIC_MODEL` | optional, default `claude-haiku-5-5` (the fast, low-cost Claude model) |

- **The Claude API has no free tier.** It needs Vasilije's own Anthropic console key with prepaid credits; every question costs money
  (small with Haiku, but not zero). Nothing in this project is connected to any Anthropic account: there is no key in the code, and
  GEO uses Claude only after someone puts their own key in the secrets and sets `GEO_PROVIDER=anthropic`.
- Same quotas, same router, same prompt, same sentinels. Set a monthly spend limit in the Anthropic console as the hard wall.
- The EEA/UK/CH block applies only to Gemini's free tier; with Claude it is off. Anthropic's 429 and 529 (overloaded) show "zauzet",
  a wrong key shows the "nije uključen" state.
- Implementation: `src/agent/server/anthropic.ts` (Messages API over REST, streamed, `anthropic-version: 2026-10-21`, thinking off and
  low effort for quick short answers), chosen in `src/agent/server/provider.ts`.

### Quotas (so one visitor cannot spend everyone's free quota)

| variable | default | meaning |
|---|---|---|
| `GEO_PER_IP_PER_HOUR` | 20 | model questions per visitor per clock hour ("Postavili ste mnogo pitanja ...") |
| `GEO_PER_IP_PER_MIN` | 6 | short burst brake per visitor (memory of one isolate) |
| `GEO_DAILY_CAP` | 300 | model calls for the whole site per UTC day, then "GEO je za danas iskoristio dnevni limit, pokušajte sutra." |

Only questions that really reach Gemini count (fixed off-topic answers and cache hits do not). The counters are incremented first and the number `add()` returns is compared with the cap, so simultaneous requests cannot both take the last free slot. In the same spirit the exact-cache key keeps word order ("jabuka poslije kruške" is not "kruška poslije jabuke"); the page context is cut to `crop`, `municipality`, `score`, `factors` before it reaches the prompt or a shared cache. Visitors are counted by an HMAC-SHA-256 of IP + day
keyed with the secret `GEO_IP_SALT` (a long random string, set it like the Gemini key: Pages dashboard, Settings, Variables and Secrets, Secret; locally it is in the git-ignored `web/.dev.vars`; generate one with `node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"`), never by the IP itself. Without the secret **no IP-derived value is kept at all**: the per-visitor and per-minute limits are off and only the site-wide `GEO_DAILY_CAP` protects the free quota, so set it before launch. Gemini's own 429 maps to the same daily state (per-day quota) or "zauzet" (per-minute rate).

Where the counters live, best first:
0. **D1 database bound as `GEO_DB`** (see "D1: counters, answer archive, lock" below): atomic `UPDATE`, no write wall, shared by every location.
1. **KV namespace bound as `GEO_KV`** (Pages project > Settings > Bindings > KV namespace; free plan: 100k reads and 1k writes a day,
   which covers about 500 model questions a day, since each counts two writes). Shared by every Cloudflare location; KV is eventually
   consistent, so a burst can overshoot a cap by a few questions.
2. **No KV bound: the Workers Cache API**, which is per data centre. Montenegrin visitors mostly reach one or two data centres, so it
   works as a cap there, but a visitor routed elsewhere starts from zero. Cache API writes may be ignored on `*.pages.dev`
   (custom domain recommended).
3. **Outside Cloudflare (tests)**: memory of one isolate.

Pick `GEO_DAILY_CAP` below the free daily request limit shown for the chosen model in Google AI Studio (the limits are not published
as fixed numbers and change), and for a hard wall add a Cloudflare rate limiting rule on `/geo/ask` (the free plan has one rule).

### D1: counters, answer archive, lock (optional binding `GEO_DB`)

Without the binding nothing changes. With it (`src/agent/server/answers.ts`, `limits.ts`, schema in `functions/geo/schema.sql`):

- **Counters** move to D1 (one atomic `INSERT ... ON CONFLICT DO UPDATE ... RETURNING`), so the KV 1,000 writes/day wall and the read-then-write race are gone.
  If D1 fails, `takeQuota` counts in the memory of the isolate instead; a D1 outage never lifts a cap.
- **Answer archive** (exact L2 cache behind the Cache API): key = SHA-256 of `CACHE_VERSION | SOURCE_VERSION | section | crop | municipality | normalised question`;
  `SOURCE_VERSION` = the `built` date of `index.bin` plus a hash of the system prompts, so a new index or prompt makes every older row unreachable
  (purged lazily, about 2% of misses; rows of an older version are removed only once they are 2 days old, so a rollback or a parallel deploy keeps its archive). Only answers that passed `finish()` (`answer`, `general`) are stored, with a 30-day TTL. Fixed lines and
  `limit`/`down`/`busy` are never stored. Stored: the masked question, section, the answer. Never an IP, a visitor hash or the page context.
- **Lock**: the request that misses both caches does `INSERT OR IGNORE INTO locks`; if it wins it calls the model, otherwise it polls the archive every
  400 ms for at most 40 s (`WAIT_MAX_MS`; the model alone needs about 11 s to the first token) and replays the answer (no model call, no quota). A lock older than 45 s (`LOCK_STALE_MS`, always above the wait) is ignored; if the holder ends without an answer
  (error, limit) the waiting request calls the model itself. Hits are labelled `fromCache` ("odgovor iz arhive").
- **Semantic cache, log-only**: with the `AI` binding, each missed question's bge-m3 vector (the same 128-dimension projection as retrieval, int8, 128 bytes)
  is stored with its answer, and the closest archived question of the same section is compared (cosine scan of at most 2,000 rows). Anything at 0.80 or above goes to the
  table `semantic_log` (similarity, `entities` = crops, places and numbers agree and the risky flag matches, `would_hit` = also above `SEMANTIC_THRESHOLD`, 0.92).
  **Nothing is served from it yet.** Read it with `npx wrangler d1 execute geosavjet-geo --remote --command "SELECT * FROM semantic_log ORDER BY similarity DESC LIMIT 50"`;
  once `would_hit` rows look like true paraphrases, serving can be switched on in `handler.ts`. `GEO_EVAL=1 npx vitest run src/agent/server/semantic.eval.test.ts`
  (needs `ollama pull bge-m3`) prints paraphrase vs near-miss similarities for 20 hand-made pairs and a suggested threshold (0.90 on 2026-11-18; the guard
  does not catch "mraz" vs "suša" at 0.86, so keep the margin).
- Free limits (D1): 5 million rows read and 100,000 rows written a day. A miss costs about 6 writes, a hit 0; the cosine scan reads one row per archived answer.

**Deploy (owner, needs `wrangler login`; nothing here has been run against the real account):**

1. DONE 2026-11-19: `geosavjet-geo` created (region EEUR, database_id 635a2919-f6db-421d-854d-182afcab4b42).
2. DONE 2026-11-19: schema applied (4 tables). Re-run `npx wrangler d1 execute geosavjet-geo --remote --file=functions/geo/schema.sql` after schema changes (safe to run again).
3. Pages project > Settings > Bindings > D1 database: variable name `GEO_DB`, database `geosavjet-geo` (production, and preview if wanted). Redeploy.
4. Check: ask one question twice; the second answer says "odgovor iz arhive". Rows: `npx wrangler d1 execute geosavjet-geo --remote --command "SELECT question, created FROM answers"`.

Do not commit a `wrangler.toml` with `pages_build_output_dir`: Pages would then take its bindings from that file instead of the dashboard.

**Local run (no Cloudflare account, local SQLite in `web/.wrangler/`, ignored by git):** `.dev.vars` holds the Gemini key.

```
cd web; npm run build
# temporary web/wrangler.toml, delete it afterwards:
#   name = "geosavjet-local" / pages_build_output_dir = "dist" / compatibility_date = "2026-11-01"
#   [[d1_databases]] binding = "GEO_DB", database_name = "geosavjet-geo", database_id = "00000000-0000-0000-0000-000000000000"
npx wrangler d1 execute geosavjet-geo --local --file=functions/geo/schema.sql
npx wrangler pages dev dist --port 8788
```

Measured on this laptop, 2026-11-18 (`Server-Timing`): first ask (model, `gemini-3.6-flash` fallback chain busy) total 11.3 s of which 10.8 s model first token and
7 ms retrieval; same ask again from the Cache API 1-9 ms; from D1 only (Cache API emptied, cold isolate) 272 ms including the index load, no model call. The local
Workers AI binding is remote-only, so the semantic log is covered by unit tests, not by this run.

### Check after the first deploy (untested outside vitest)

`curl https://<site>/geo/health` should show `"key":true`. Then ask one farming question in the panel and one off-topic question.

## `kupalista/[[path]].ts` and `hidro/[[path]].ts`: official water data (Voda page)

Both are thin wrappers; the logic is `src/analysis/waterproxy.ts` (tested by `waterproxy.test.ts`). The partners (JP Morsko dobro,
ZHMS) agreed, through the project partner, to their data being shown through our server (owner, 2026-11-10). No key, no secret.

- `GET /kupalista/calendar?godina=Y`, `/kupalista/round?godina=Y&rb=N` (rb 1-20, or `-Y` for the season class),
  `/kupalista/beach?godina=Y&id=N`: monitoring.morskodobro.me, asked politely (one session cookie with `lang=me`, form POST).
  Edge cache: 6 h from 15 May to 20 October, 7 days outside the season, 30 days for past years.
- `GET /hidro/series?s=10XXXX10`: one ZHMS automatic hydrological station (`aws-graph-h.php`), parsed to the last 7 days of
  water level and temperature. Edge cache 30 min. ZHMS sends an incomplete TLS chain (Let's Encrypt "YE2" intermediate missing);
  if the Workers runtime refuses it, the answer is `{ok:false, why:"tls"}`.
- Answers are `{ok:true, fetched, data}` or `{ok:false, why}`. Same origin and GET only; query string at most 120 characters.
- When either proxy fails (and always in `npm run dev`, which has no functions), the page uses the snapshots
  `public/data/water/bathing*.json` and `hydro_live.json` (scripts 18 and 19) and says so next to the data.
- Untested outside Cloudflare: after the first deploy, check `/kupalista/calendar?godina=2026` and `/hidro/series?s=10PDGR10`.
