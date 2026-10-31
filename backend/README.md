# GEO Savjetnik backend

Question-and-answer service for the GEO panel. **What it is:** retrieval over our own documents plus a local
language model (Qwen 2.5 7B through Ollama). **What it is not:** an agronomist, or free-form AI. It answers only from
the retrieved text and the search result the visitor sees, shows the sources, and refuses everything else.
User-facing text is Bosnian (Latin, ijekavica); code and docs are English. No API keys exist anywhere in this code.

## Layout

```
backend/
  geo/app.py       FastAPI app (create_app factory): POST /ask, GET /health
  geo/rag.py       pipeline: guard -> embed -> search -> prompt -> model -> checks; hidden system prompt
  geo/guard.py     PII masking, injection / rude / off-topic keyword gate, refusal line
  geo/llm.py       THE model interface (chat + embed + ping). Ollama today; swap provider here only
  geo/store.py     vector store interface + SQLite/numpy implementation (swap for Supabase pgvector)
  geo/chunking.py  ~800-char chunks, 150 overlap
  geo/ingest.py    PDF / HTML / txt / md / advisory.json -> chunks -> embeddings -> store
  geo/infra.py     in-process answer cache, per-IP rate limiter, JSONL trace
  scripts/ingest.py  command-line ingestion
  data/sources.json  file name -> {title, url, topics}; edit this when you add documents
                     (data/sources_extra.json, if present, fills gaps for files not listed)
  data/own_docs/     small texts we wrote ourselves, indexed with the rest
  evals/             questions.jsonl + run_evals.py (against the live service)
  tests/             pytest, no Ollama needed (model and embeddings are faked)
```

## Run

Needs Ollama running with `qwen2.5:7b-instruct` and `nomic-embed-text` (`ollama pull <name>`).
Python is the project venv, from the repo root:

```
C:/geosavjet-venv/Scripts/python.exe -m pip install fastapi uvicorn pypdf httpx pytest numpy
C:/geosavjet-venv/Scripts/python.exe backend/scripts/ingest.py          # build the index (once, then on changes)
cd backend
C:/geosavjet-venv/Scripts/python.exe -m uvicorn geo.app:create_app --factory --host 127.0.0.1 --port 8000
```

Try it:

```
curl -s http://127.0.0.1:8000/health
curl -s -X POST http://127.0.0.1:8000/ask -H "content-type: application/json" \
  -d '{"question":"Koliko je maslina osjetljiva na mraz?","topic":"kultura"}'
```

Request: `{question, topic: pretraga|kultura|bolesti|zemljiste_voda|podrske, context?: {crop, municipality, score, factors}}`.
Response: `{answer, sources:[{title,url}], refused, note?}`. `note` appears when the answer holds a number >= 10 that
is not in the retrieved text or the context ("provjerite brojeve u izvoru"). HTTP 429 = rate limit, 503 = model down.

Settings are environment variables (`GEO_CHAT_MODEL`, `GEO_OLLAMA_URL`, `GEO_TOP_K`, `GEO_MAX_ANSWER_TOKENS`,
`GEO_MIN_CHUNK_SCORE`, `GEO_OFFTOPIC_SCORE`, `GEO_RATE_LIMIT_PER_MIN`, `GEO_CORS_ORIGINS`, ...), see `geo/config.py`.

## Tests and evals

```
cd backend && C:/geosavjet-venv/Scripts/python.exe -m pytest -q          # unit tests, no Ollama
C:/geosavjet-venv/Scripts/python.exe backend/evals/run_evals.py          # 26 questions against the live service
```

The eval checks are mechanical (exact refusal line, sources present, no prompt leak, no PII echo, no dose-like
quantity where there is no data). They do not judge agronomic correctness: read the printed answers. Run them before
any prompt, threshold or document change ships.

## How a question is handled (cheapest step first)

1. Mask emails and phone numbers; cap length to 500 characters.
2. Cache lookup (normalised question + topic + context).
3. Keyword gate: injection phrases, rude words, obvious off-topic words -> exact refusal line, **no model call**.
4. Hybrid retrieval: embed the question (Bosnian terms are expanded to English search terms, because many documents
   are English), score every chunk by cosine similarity plus a bonus for each shared word stem, take the top 3.
   A question with no farming keyword and no search context whose best chunk is below `GEO_OFFTOPIC_SCORE` is
   refused without a model call.
5. A chunk counts as relevant only if it shares at least two word stems with the question (and clears a cosine
   floor). No relevant chunk and no search context -> "U mojim dokumentima nema tog podatka." with no model call.
6. Chunks that themselves contain instruction-like text are dropped; the rest go into the prompt as DATA.
7. Model call (answer capped at 220 tokens, one at a time). Output is masked again, prompt leaks become a refusal,
   numbers not found in the evidence get a `note`.
8. One line per request goes to `data/trace.jsonl` (masked question, chunk ids, answer, ms).

Why word stems: `nomic-embed-text` gave 0.70-0.78 cosine for almost any Bosnian text (it is an English model), so a
cosine threshold alone could not tell relevant from irrelevant or on-topic from off-topic. The stem match is crude
but works. An embedding model that is truly multilingual (for example `bge-m3`, if it runs acceptably on this CPU)
would probably help most; changing it means re-running ingestion. Re-tune thresholds with the evals when the
corpus or the embedding model changes.

## Ingestion

`scripts/ingest.py` reads `C:\geosavjet-data\raw\docs` (override with `--docs`): PDF (pypdf), HTML (tags stripped),
txt, md, and `web/public/data/advisory.json` (regional centres, turned into sentences). Unreadable files are skipped
with a message. Titles and URLs come from `data/sources.json`; a file not listed there is still indexed, with its
file name as the title and no URL. Re-running only re-embeds files whose content hash changed. Raw documents stay out of
git; the built index (`data/index.sqlite`) is git-ignored too and is rebuilt by the command above.

`data/own_docs/*.md` holds texts we wrote ourselves (currently `geosavjet_explanations.md`: how to read the result,
confidence levels, what the satellite cannot see, copied from the web app's Bosnian templates). They are indexed
too. Not ingested yet: the 161 per-crop/per-municipality result texts (the spec wants them as documents). For now
the popup passes the current result as `context`, which the model sees directly.

## Hosting when the laptop is off

The web app is a static site and can sit on Cloudflare Pages, Netlify or GitHub Pages. The GEO API is a Python
service and needs a host. Options below are **from memory and must be re-checked before use** (free tiers, limits and
terms change):

- **Hugging Face Spaces, free CPU Docker space.** Easy to deploy, but about 16 GB RAM and slow CPUs; a 7B model will be
  very slow, a 3B or smaller model is realistic. Spaces sleep when idle.
- **Oracle Cloud Always Free, ARM VM.** Reported to offer up to 4 cores and 24 GB RAM, enough to hold a 7B model
  quantised, on CPU. Most capable free option, but sign-up can be fussy and capacity varies.
- **Free hosted LLM API (Google AI Studio free tier, Groq free tier).** No big machine needed; write a second provider
  class in `geo/llm.py` (the key lives in the host's `.env`, never in the frontend). Free tiers have rate limits and
  may use prompts for improvement: check the terms before sending anything, and note that Bosnian quality differs per model.

Whatever the host: keep the in-process cache and rate limit, set `GEO_CORS_ORIGINS` to the site's address, and run
the evals again after switching model, because refusal behaviour changes with the model.

## Known limits

- CPU-only 7B model: expect tens of seconds per model-backed answer (see measurements in the task report).
- `nomic-embed-text` is mostly English; Bosnian questions are matched to English documents with a small term
  expansion list (`_EXPAND` in `rag.py`). Quality is limited until Bosnian-language documents are added.
- The corpus has no plant-disease or product documents, so "bolesti" questions will mostly get the no-data line. That
  is intended: it must never invent products or doses.
- Rate limit and cache are per process; fine for one server.
