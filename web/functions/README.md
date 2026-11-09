# Cloudflare Pages Functions

`pvgis/[[path]].ts` serves `/pvgis/<endpoint>` in production, because PVGIS sends no CORS header and the browser cannot call it directly.
In dev and `vite preview` the same path is handled by the proxy in `vite.config.ts`, so `src/site/solarni/api.ts` always calls `/pvgis/...`.

- Allowed endpoints: `PVcalc`, `seriescalc`, `MRcalc`. Anything else gives 404.
- Query string limit: 600 characters (414 above that).
- Edge cache: 24 hours for successful answers (Cloudflare Cache API).
- CORS: same origin only. Other origins get 403.
- Needs no secret and no key. Deployed automatically with the site when the Pages project builds `web/` (output `dist`, functions folder `functions`).
- Untested outside Cloudflare: check it once after the first deploy with `/pvgis/PVcalc?lat=42.44&lon=19.26&peakpower=1&loss=14&angle=35&aspect=0&outputformat=json`.

## `geo/[[path]].ts`: GEO Savjetnik (retrieval + Gemini)

Serves `GET /geo/health` and `POST /geo/ask` for the GEO panel on every page (`src/site/geo-chat.ts`). The logic lives in
`src/agent/server/handler.ts` (tested by `src/agent/server/server.test.ts`); this file only passes Cloudflare's request and env.

- **Retrieval**: the static files `public/geo/index.bin` (chunks, BM25, synonym groups; about 4.9 MiB) and `public/geo/vectors.bin`
  (bge-m3 vectors reduced to 128 dimensions, int8; about 1.2 MiB), built by `backend/scripts/export_web_index.py`. BM25 always;
  the dense channel only when a Workers AI binding named `AI` exists (query embeddings with `@cf/baai/bge-m3`).
- **Model**: Gemini over REST, default `gemini-3.5-flash-lite` (override with `GEMINI_MODEL`), streamed back to the browser as SSE.
- **Off-topic**: a keyword router answers with one fixed line before any model call; the model must answer `VAN_TEME` or `NEMA_PODATKA`
  instead of improvising, and the server swaps those for the fixed lines.
- **Visitors from the EU, EEA, UK and Switzerland** get a polite "not available" state: the Gemini API terms allow only paid services
  for them. Set `GEO_ALLOW_EEA=1` only after switching the project to a paid tier.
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

### Quotas (so one visitor cannot spend everyone's free quota)

| variable | default | meaning |
|---|---|---|
| `GEO_PER_IP_PER_HOUR` | 20 | model questions per visitor per clock hour ("Postavili ste mnogo pitanja ...") |
| `GEO_PER_IP_PER_MIN` | 6 | short burst brake per visitor (memory of one isolate) |
| `GEO_DAILY_CAP` | 300 | model calls for the whole site per UTC day, then "GEO je za danas iskoristio dnevni limit, pokušajte sutra." |

Only questions that really reach Gemini count (fixed off-topic answers and cache hits do not). Visitors are counted by a hash of IP + day,
never by the IP itself. Gemini's own 429 maps to the same daily state (per-day quota) or "zauzet" (per-minute rate).

Where the counters live, best first:
1. **KV namespace bound as `GEO_KV`** (Pages project > Settings > Bindings > KV namespace; free plan: 100k reads and 1k writes a day,
   which covers about 500 model questions a day, since each counts two writes). Shared by every Cloudflare location; KV is eventually
   consistent, so a burst can overshoot a cap by a few questions.
2. **No KV bound: the Workers Cache API**, which is per data centre. Montenegrin visitors mostly reach one or two data centres, so it
   works as a cap there, but a visitor routed elsewhere starts from zero. Cache API writes may be ignored on `*.pages.dev`
   (custom domain recommended).
3. **Outside Cloudflare (tests)**: memory of one isolate.

Pick `GEO_DAILY_CAP` below the free daily request limit shown for the chosen model in Google AI Studio (the limits are not published
as fixed numbers and change), and for a hard wall add a Cloudflare rate limiting rule on `/geo/ask` (the free plan has one rule).

### Check after the first deploy (untested outside vitest)

`curl https://<site>/geo/health` should show `"key":true`. Then ask one farming question in the panel and one off-topic question.
