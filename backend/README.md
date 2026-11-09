# GEO Savjetnik backend

Question-and-answer service for the GEO panel. **What it is:** retrieval over our own documents plus a local
language model (Qwen 2.5 7B through Ollama). **What it is not:** an agronomist, or free-form AI. It answers only from
the retrieved text and the search result the visitor sees, shows the sources, and refuses everything else.
User-facing text is Bosnian (Latin, ijekavica); code and docs are English. No API keys exist anywhere in this code.

## Layout

```
backend/
  geo/app.py       FastAPI app (create_app factory): POST /ask, GET /health
  geo/rag.py       pipeline: guard -> retrieve -> prompt -> model -> checks; hidden system prompt
  geo/retrieval.py THE retrieval pipeline: rewrite -> dense + BM25 -> RRF -> rerank -> evidence threshold
  geo/hybrid.py    HybridStore: SQLite chunks + FTS5 (BM25) + one vector per chunk per embedding model
  geo/lexical.py   diacritic folding, light Bosnian/Croatian/Serbian + English stemmer, stop words, FTS5 query
  geo/rewrite.py   query rewriting: synonym groups (data/synonyms.json), typo repair, optional model multi-query
  geo/rerank.py    cross-encoder reranker on onnxruntime (CPU), models in data/models/ (git-ignored)
  geo/guard.py     PII masking, injection / rude / off-topic keyword gate, refusal line
  geo/llm.py       THE model interface (chat + embed + ping). Ollama today; swap provider here only
  geo/store.py     vector store interface + SQLite/numpy implementation (swap for Supabase pgvector)
  geo/chunking.py  ~800-char chunks, 150 overlap
  geo/ingest.py    PDF / HTML / txt / md / advisory.json -> chunks -> embeddings -> store
  geo/infra.py     in-process answer cache, per-IP rate limiter, JSONL trace
  scripts/ingest.py  command-line ingestion (old index, or --hybrid into a new file)
  scripts/reindex.py builds data/index_v2.sqlite from the old index: BM25 table + nomic and bge-m3 vectors
  data/sources.json  file name -> {title, url, topics}; edit this when you add documents
                     (data/sources_extra.json, if present, fills gaps for files not listed)
  data/own_docs/     small texts we wrote ourselves, indexed with the rest
  data/synonyms.json query expansion groups (edit by hand, then run the retrieval eval)
  evals/             questions.jsonl + run_evals.py (answers, against the live service)
                     retrieval_set.jsonl + retrieval_eval.py (labelled retrieval metrics) + reports/
  tests/             pytest, no Ollama needed (model and embeddings are faked)
```

## Run

Needs Ollama running with `qwen2.5:7b-instruct`, `nomic-embed-text` and `bge-m3` (`ollama pull <name>`), the hybrid
index `data/index_v2.sqlite` (see "Hybrid retrieval" below) and, for reranking, the cross-encoder files in
`data/models/`. Without the hybrid index the service falls back to the old single-vector path; without the reranker
files it runs hybrid search without reranking (GET /health shows which mode is active).
Python is the project venv, from the repo root:

```
C:/geosavjet-venv/Scripts/python.exe -m pip install fastapi uvicorn pypdf httpx pytest numpy onnxruntime tokenizers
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
Retrieval switches (`1` / `0`): `GEO_HYBRID` (the whole new pipeline), `GEO_LEXICAL` (BM25), `GEO_REWRITE` (synonyms and
typo repair), `GEO_LLM_REWRITE` (qwen multi-query, off), `GEO_RERANK`. Values: `GEO_DENSE_MODEL` (bge-m3),
`GEO_RERANK_MODEL` (mmarco-mminilm or `none`), `GEO_RERANK_TOP` (12), `GEO_RERANK_MAXLEN` (256), `GEO_RERANK_MIN` (-2.0),
`GEO_LEXICAL_WEIGHT` (0.5), `GEO_CANDIDATES`, `GEO_RRF_K`.

## Tests and evals

```
cd backend && C:/geosavjet-venv/Scripts/python.exe -m pytest -q          # unit tests, no Ollama
C:/geosavjet-venv/Scripts/python.exe backend/evals/run_evals.py          # 26 questions against the live service
C:/geosavjet-venv/Scripts/python.exe backend/evals/retrieval_eval.py     # retrieval metrics, see "Hybrid retrieval"
```

The eval checks are mechanical (exact refusal line, sources present, no prompt leak, no PII echo, no dose-like
quantity where there is no data). They do not judge agronomic correctness: read the printed answers. Run them before
any prompt, threshold or document change ships.

## How a question is handled (cheapest step first)

1. Mask emails and phone numbers; cap length to 500 characters.
2. Cache lookup (normalised question + topic + context).
3. Keyword gate: injection phrases, rude words, obvious off-topic words -> exact refusal line, **no model call**.
4. Retrieval (`geo/retrieval.py`, see "Hybrid retrieval"). A question with no farming keyword and no search context
   whose evidence is weak is refused without a model call.
5. A chunk counts as relevant only if its cross-encoder score clears `GEO_RERANK_MIN`. No relevant chunk and no search
   context -> "U mojim dokumentima nema tog podatka." with no model call.
6. Chunks that themselves contain instruction-like text are dropped; the rest go into the prompt as DATA.
7. Model call (answer capped at 220 tokens, one at a time). Output is masked again, prompt leaks become a refusal,
   numbers not found in the evidence get a `note`.
8. One line per request goes to `data/trace.jsonl` (masked question, chunk ids, answer, ms; in hybrid mode also the top ids of every stage: dense, lexical, fused, rerank, plus the rewrite and per-stage milliseconds).

## Hybrid retrieval (how it works, how to rebuild, how it was measured)

```
question
  -> rewrite     fold diacritics, stem, add synonym groups (data/synonyms.json), repair typos against the index vocabulary
  -> dense       bge-m3 vectors, cosine, top 40            \
  -> lexical     SQLite FTS5, BM25 on folded + stemmed text, top 40  / Reciprocal Rank Fusion (k=60, BM25 weight 0.5)
  -> rerank      cross-encoder (mmarco-mMiniLMv2, int8 ONNX, CPU) reads the best 12 fused chunks
  -> threshold   best rerank logit < GEO_RERANK_MIN (-2.0): "no good evidence" -> no-data line, no model call
  -> top 3 chunks with logit >= threshold go to the prompt (still as DATA, still cited, injection-looking chunks dropped)
```

Optional extra: `GEO_LLM_REWRITE=1` asks qwen for alternative phrasings (multi-query). Measured: +0.025 MRR for about +6 s
per question, so it stays off.

**Rebuild the index.** The hybrid index is a separate file, the old one is never touched:

```
ollama pull bge-m3                                   # 1.2 GB
C:/geosavjet-venv/Scripts/python.exe backend/scripts/reindex.py --models nomic-embed-text,bge-m3
```

It copies the chunks (same ids) from `data/index.sqlite`, reuses the nomic vectors, builds the FTS5 table and embeds every
chunk with bge-m3 (about 65 minutes for 5157 chunks on this laptop CPU; resumable). After changing `geo/lexical.py`
rebuild only the BM25 table: `reindex.py --fts-only`. To build from the documents instead:
`GEO_EMBED_MODEL=bge-m3 python backend/scripts/ingest.py --hybrid --db backend/data/index_v2.sqlite`.

**Reranker files** (git-ignored, ~120 MB). Download into `backend/data/models/mmarco-mminilm/`:
`config.json`, `tokenizer.json`, `tokenizer_config.json`, `special_tokens_map.json` and `onnx/model_quint8_avx2.onnx` from
`https://huggingface.co/cross-encoder/mmarco-mMiniLMv2-L12-H384-v1/resolve/main/` (save the ONNX file next to the others).
Python packages: `onnxruntime`, `tokenizers`. No PyTorch.

**Run the evaluation** (Ollama must be running; takes a few minutes, rerank configs are the slow ones):

```
C:/geosavjet-venv/Scripts/python.exe backend/evals/retrieval_eval.py --list
C:/geosavjet-venv/Scripts/python.exe backend/evals/retrieval_eval.py --validate        # every label has evidence in the index
C:/geosavjet-venv/Scripts/python.exe backend/evals/retrieval_eval.py --configs baseline,best --tag mytest --sweep
```

`evals/retrieval_set.jsonl` has 56 labelled Bosnian questions: 20 farming, 13 spelling variants (no diacritics, typos,
"vinograd" for "vinova loza", ekavian, English), 7 ecology / water / solar questions that the climate and IPARD documents
do answer, 6 on-topic questions the corpus cannot answer, 10 off-topic. Labels were set by reading the index: a question
lists the documents that contain the answer, plus a regex on the chunk text (`--validate` proves every listed document has
at least one matching chunk). Labels are not exhaustive (another document may also answer; it then counts as a miss for
every config alike). Business-location and water-monitoring questions are labelled "no answer": those datasets are not in
the document index. The report goes to `evals/reports/<tag>.json` and `.md`.

**Results** (56 questions, 40 answerable; doc = document-level, chunk = judged by the evidence regex; no-ans = precision /
recall of "no evidence" on the 16 unanswerable questions / false refusals of answerable ones; latency = retrieval only,
mean ms, query embedding included):

| config | doc recall@5 | doc MRR@10 | doc nDCG@10 | chunk hit@5 | chunk MRR@10 | AUC | no-ans prec / recall / false refusals | ms |
|---|---|---|---|---|---|---|---|---|
| baseline (old pipeline: nomic + stem bonus) | 0.758 | 0.691 | 0.693 | 0.725 | 0.594 | 0.644 | 68% / 81% / 15% | 171 |
| nomic vectors only (new index) | 0.646 | 0.562 | 0.565 | 0.600 | 0.483 | 0.739 | 81% / 81% / 8% | 96 |
| BM25 only | 0.708 | 0.603 | 0.618 | 0.650 | 0.566 | 0.940 | 86% / 38% / 2% | 23 |
| nomic + BM25 (RRF) | 0.708 | 0.642 | 0.644 | 0.725 | 0.593 | 0.739 | 86% / 38% / 2% | 95 |
| bge-m3 vectors only | 0.954 | 0.846 | 0.860 | 0.850 | 0.775 | 0.938 | 81% / 81% / 8% | 131 |
| bge-m3 + BM25 (RRF, weight 1.0) | 0.904 | 0.749 | 0.785 | 0.775 | 0.653 | 0.938 | 86% / 38% / 2% | 128 |
| + query rewrite | 0.917 | 0.823 | 0.834 | 0.925 | 0.757 | 0.938 | 83% / 31% / 2% | 134 |
| + BM25 weight 0.5 | 0.954 | 0.842 | 0.857 | 0.925 | 0.749 | 0.938 | 80% / 75% / 8% | 138 |
| + rerank mmarco, top 20, 384 tokens | 0.917 | 0.860 | 0.865 | 0.850 | 0.786 | 0.942 | 92% / 75% / 2% | 1855 |
| + rerank jina-v2, top 20 | 0.917 | 0.858 | 0.856 | 0.850 | 0.743 | 0.973 | 100% / 25% / 0% (*) | 4845 |
| **final: bge-m3 + BM25 0.5 + rewrite + rerank top 12, 256 tokens** | 0.954 | 0.850 | 0.860 | 0.900 | 0.773 | 0.948 | 92% / 69% / 2% | 1072 |
| final + qwen multi-query rewrite | 0.963 | 0.875 | 0.885 | 0.875 | 0.801 | 0.945 | 91% / 62% / 2% | 7267 |

Honest reading:
- The biggest gain is the embedding model: **bge-m3 alone** takes doc recall@5 from 0.76 to 0.95. `nomic-embed-text` on the
  new index is worse than the old pipeline, whose stem bonus was compensating for it. The old pipeline also had 15% false
  refusals.
- **BM25 alone ranks weakly but separates answerable from unanswerable questions well** (AUC 0.94 vs 0.74 for nomic).
- **Fusion with BM25 did not help at equal weight**: bge-m3 + BM25 (1.0) is worse than bge-m3 alone on document metrics.
  BM25 weight 0.5 recovers the recall; the rewrite helps the chunk-level metrics. On this set the gain from BM25 on top of
  bge-m3 is small; it earns its place on exact terms (names, codes, typos).
- **Reranking** does not raise recall@5 (the candidates were already good) but raises MRR and gives a score that
  separates "answer exists" from "no answer": 92% precision at 69% recall, 2% false refusals, at the -2.0 threshold.
  Top 20 / 384 tokens cost 1.7 s, over the 1.5 s budget; top 12 / 256 tokens costs about 0.75 s with the same quality.
- jina-reranker-v2 separates best (AUC 0.973) but costs 4.7 s per question here. Its row (*) uses the mmarco threshold,
  which is the wrong scale for it, so its no-answer numbers are not comparable.
- The qwen multi-query rewrite is not worth +6 s.
- 40 answerable questions is small: differences of 0.02-0.03 are noise. The threshold (-2.0) was chosen on the same 56
  questions (largest round value with zero false refusals), so it is provisional and optimistic; re-tune with `--sweep`
  when the corpus changes. Rows before the final one used BM25 weight 1.0 and rerank top 20. No-answer columns of
  configs without a reranker use the old rule "the chunk shares two question word stems".

Per-stage latency inside the running service (idle CPU): rewrite 0-70 ms, query embedding ~100 ms, vector search
~5-180 ms, BM25 ~4 ms, fusion ~10 ms, rerank ~0.75 s, total about 0.9-1.1 s before the model call (which takes 6-35+ s
on this CPU).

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

## GEO on Cloudflare (production, free)

The published site does not run this FastAPI service. It runs a Cloudflare Pages Function (`web/functions/geo/[[path]].ts`, logic in
`web/src/agent/server/`) that does retrieval on static files exported from this index and calls the Gemini API with a server-side
secret. This service stays the **local dev fallback** (`VITE_GEO_URL=http://127.0.0.1:8000` in `web/.env.local`, then `npm run dev`).

**Export the index** after any change to the documents, `own_docs/`, `synonyms.json` or `geo/lexical.py`:

```
C:/geosavjet-venv/Scripts/python.exe backend/scripts/export_web_index.py              # index.bin + vectors.bin (Ollama only for new own_docs)
C:/geosavjet-venv/Scripts/python.exe backend/scripts/export_web_index.py --fixtures   # test fixtures, after lexical changes
```

It writes `web/public/geo/index.bin` (chunks, BM25 postings, synonym groups and the lexical rules, so the TypeScript tokenizer
matches `geo/lexical.py`) and `web/public/geo/vectors.bin` (bge-m3 vectors, PCA to 128 dimensions, int8). `own_docs/*.md` files not yet
in the sqlite index are chunked and embedded during the export (currently `geosavjet_alati.md`, how the four tools work).

**Measured** on `evals/retrieval_set.jsonl` (`GEO_EVAL=1 npx vitest run src/agent/server/retrieval.eval.test.ts` in `web/`, query
vectors from local Ollama bge-m3): BM25 + synonyms alone doc recall@5 0.80, MRR 0.63, about 2 ms; with the dense channel (128 dims)
recall@5 0.875, MRR 0.70, about 5.5 ms of CPU per question on this laptop. Full 1024 dims gave 0.90 but cost about 17 ms, over the free
Worker budget of 10 ms CPU per request; 256 dims gave 0.85. There is no cross-encoder on Cloudflare, so the "no evidence" decision is
weaker than here: the model itself must answer `NEMA_PODATKA` when the excerpts do not hold the answer. Evidence floors
(`EVIDENCE` in `retrieval.ts`) are provisional. The Workers AI bge-m3 vectors are assumed to match Ollama's bge-m3 (same BAAI model);
this is not verified, check recall once after the first deploy with the binding on.

**Gemini free tier, read before launch:**
- Free tier limits are low and change without notice; Google does not publish fixed numbers. Check the current per-minute and per-day
  limits of the chosen model in Google AI Studio and keep `GEO_DAILY_CAP` below them.
- On the free tier ("Unpaid Services") Google uses prompts and answers to improve its products, and human reviewers may read them.
  The privacy page must say so, and visitors must not type personal data (the panel says so under the field, and the function masks
  e-mails and phone numbers).
- The free tier may not be offered to users in the EU/EEA, UK or Switzerland; the function answers those visitors with a polite
  "not available" state (`GEO_ALLOW_EEA=1` lifts this on a paid tier). Users must be 18 or older under the API terms.
- Fallback for running our own model: Oracle Cloud Always Free (ARM VM, see "Hosting when the laptop is off") with this FastAPI service.

## Known limits

- CPU-only 7B model: expect tens of seconds per model-backed answer (see measurements in the task report).
- The old path (`GEO_HYBRID=0`, or no `index_v2.sqlite`) uses `nomic-embed-text`, which is mostly English, plus the small
  `_EXPAND` term list in `rag.py`. The hybrid path uses multilingual `bge-m3` and `data/synonyms.json` instead.
- The document index holds farming, climate and subsidy documents only. Solar, water-monitoring and business-location
  questions get the no-data line until those sources are indexed as documents.
- The corpus has no plant-disease or product documents, so "bolesti" questions will mostly get the no-data line. That
  is intended: it must never invent products or doses.
- Rate limit and cache are per process; fine for one server.
