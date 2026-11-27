# GEO Savjetnik backend

FastAPI service for the GEO panel. It answers only from retrieved text: our own documents, with a local model
(Qwen 2.5 7B through Ollama). Everything else gets a refusal line. User-facing text is Bosnian; code and docs are
English. No API keys in this code.

Production runs on Cloudflare ([web/functions/README.md](../web/functions/README.md)). This service is the local dev fallback.

## Layout

```
backend/
  geo/app.py          FastAPI app (create_app factory): POST /ask, GET /health
  geo/rag.py          guard -> retrieve -> prompt -> model -> checks; hidden system prompt
  geo/retrieval.py    rewrite -> dense + BM25 -> RRF -> rerank -> evidence threshold
  geo/hybrid.py       SQLite chunks, FTS5 (BM25), one vector per chunk per embedding model
  geo/lexical.py      diacritic folding, stemmer, stop words, FTS5 query
  geo/rewrite.py      synonym groups, typo repair, optional model multi-query
  geo/rerank.py       cross-encoder on onnxruntime (CPU), models in data/models/ (git-ignored)
  geo/guard.py        PII masking, injection/rude/off-topic gate, refusal line
  geo/llm.py          model interface (chat, embed, ping). Ollama today; swap providers here only
  geo/store.py        vector store interface, SQLite/numpy implementation
  geo/ingest.py       PDF/HTML/txt/md/advisory.json -> chunks -> embeddings -> store
  geo/infra.py        answer cache, per-IP rate limiter, JSONL trace
  scripts/            ingest.py, reindex.py, export_web_index.py
  data/sources.json   file -> {title, url, topics}; edit when adding documents
  data/synonyms.json  query expansion groups (run the retrieval eval after editing)
  evals/              run_evals.py (live service), retrieval_eval.py (labelled metrics)
  tests/              pytest, no Ollama needed (model and embeddings faked)
```

## Setup

Requirements:

- Ollama with `qwen2.5:7b-instruct`, `nomic-embed-text` and `bge-m3` (`ollama pull <name>`).
- The hybrid index `data/index_v2.sqlite` (see [Rebuild the index](#rebuild-the-index)).
- Reranker files in `data/models/` (optional).

Without the hybrid index the service uses the old single-vector path. Without reranker files it skips reranking.
`GET /health` shows the active mode.

From the repo root, with the project venv:

```
C:/geosavjet-venv/Scripts/python.exe -m pip install fastapi uvicorn pypdf httpx pytest numpy onnxruntime tokenizers
C:/geosavjet-venv/Scripts/python.exe backend/scripts/ingest.py          # build the index (once, then on changes)
cd backend
C:/geosavjet-venv/Scripts/python.exe -m uvicorn geo.app:create_app --factory --host 127.0.0.1 --port 8000
```

```
curl -s http://127.0.0.1:8000/health
curl -s -X POST http://127.0.0.1:8000/ask -H "content-type: application/json" \
  -d '{"question":"Koliko je maslina osjetljiva na mraz?","topic":"kultura"}'
```

## API

- `POST /ask`: `{question, topic, context?}`. `topic`: `pretraga`, `kultura`, `bolesti`, `zemljiste_voda`,
  `podrske`. `context`: `{crop, municipality, score, factors}`.
- Response: `{answer, sources: [{title, url}], refused, note?}`. `note` appears when the answer has a number of 10 or
  more that is absent from the evidence and context.
- `429` rate limit, `503` model down.

## Configuration

Environment variables; defaults in `geo/config.py`.

- Limits and model: `GEO_CHAT_MODEL`, `GEO_OLLAMA_URL`, `GEO_TOP_K`, `GEO_MAX_ANSWER_TOKENS`, `GEO_MIN_CHUNK_SCORE`,
  `GEO_OFFTOPIC_SCORE`, `GEO_RATE_LIMIT_PER_MIN`, `GEO_CORS_ORIGINS`.
- Switches (`1`/`0`): `GEO_HYBRID` (whole new pipeline), `GEO_LEXICAL` (BM25), `GEO_REWRITE`, `GEO_LLM_REWRITE` (off),
  `GEO_RERANK`.
- Retrieval values: `GEO_DENSE_MODEL` (bge-m3), `GEO_RERANK_MODEL` (`mmarco-mminilm` or `none`), `GEO_RERANK_TOP` (12),
  `GEO_RERANK_MAXLEN` (256), `GEO_RERANK_MIN` (-2.0), `GEO_LEXICAL_WEIGHT` (0.5), `GEO_CANDIDATES`, `GEO_RRF_K`.

## Request handling

1. Mask e-mails and phone numbers; cap the question at 500 characters.
2. Cache lookup (normalised question, topic, context).
3. Keyword gate (injection, rude, off-topic words): refusal line, no model call.
4. Retrieval. Weak evidence on a question with no farming keyword and no search context: refused, no model call.
5. A chunk is relevant only if its cross-encoder score clears `GEO_RERANK_MIN`. None relevant and no search context:
   "U mojim dokumentima nema tog podatka.", no model call.
6. Chunks with instruction-like text are dropped. The rest enter the prompt as DATA.
7. Model call (220 tokens max, one at a time). Output is masked again; prompt leaks become a refusal; numbers not found
   in the evidence get a `note`.
8. One trace line per request in `data/trace.jsonl`.

## Tests and evals

```
cd backend && C:/geosavjet-venv/Scripts/python.exe -m pytest -q          # unit tests, no Ollama
C:/geosavjet-venv/Scripts/python.exe backend/evals/run_evals.py          # 26 questions, live service
C:/geosavjet-venv/Scripts/python.exe backend/evals/retrieval_eval.py     # retrieval metrics
```

Eval checks are mechanical: exact refusal line, sources present, no prompt leak, no PII echo, no dose-like quantity
without data. They do not judge agronomic correctness, so read the answers. Run the evals before any prompt,
threshold or document change ships.

## Hybrid retrieval

```
question
  -> rewrite     fold diacritics, stem, synonym groups, typo repair against the index vocabulary
  -> dense       bge-m3, cosine, top 40                                   \
  -> lexical     FTS5 BM25 on folded + stemmed text, top 40                / RRF (k=60, BM25 weight 0.5)
  -> rerank      cross-encoder (mmarco-mMiniLMv2, int8 ONNX, CPU), best 12 fused chunks
  -> threshold   best logit < GEO_RERANK_MIN (-2.0): no-data line, no model call
  -> top 3 chunks with logit >= threshold go to the prompt as DATA, still cited
```

`GEO_LLM_REWRITE=1` (qwen multi-query) added +0.025 MRR for about 6 s per question, so it stays off.

### Rebuild the index

The hybrid index is a separate file; `data/index.sqlite` is never touched.

```
ollama pull bge-m3                                   # 1.2 GB
C:/geosavjet-venv/Scripts/python.exe backend/scripts/reindex.py --models nomic-embed-text,bge-m3
```

It copies chunks (same ids), reuses nomic vectors, builds FTS5 and embeds every chunk with bge-m3: about 65 minutes for
5157 chunks on a laptop CPU, resumable. After changing `geo/lexical.py`, run `reindex.py --fts-only`. To build from the
documents instead: `GEO_EMBED_MODEL=bge-m3 python backend/scripts/ingest.py --hybrid --db backend/data/index_v2.sqlite`.

### Reranker files

Git-ignored, about 120 MB. Save into `backend/data/models/mmarco-mminilm/`: `config.json`, `tokenizer.json`,
`tokenizer_config.json`, `special_tokens_map.json`, and `onnx/model_quint8_avx2.onnx`, from
`https://huggingface.co/cross-encoder/mmarco-mMiniLMv2-L12-H384-v1/resolve/main/`. Packages: `onnxruntime`,
`tokenizers`. No PyTorch.

### Evaluation

```
C:/geosavjet-venv/Scripts/python.exe backend/evals/retrieval_eval.py --list
C:/geosavjet-venv/Scripts/python.exe backend/evals/retrieval_eval.py --validate        # every label has evidence in the index
C:/geosavjet-venv/Scripts/python.exe backend/evals/retrieval_eval.py --configs baseline,best --tag mytest --sweep
```

`evals/retrieval_set.jsonl`: 56 labelled questions (40 answerable, 16 not). Reports go to `evals/reports/<tag>.json`
and `.md`.

| config | doc recall@5 | doc MRR@10 | no-answer precision / recall / false refusals |
|---|---|---|---|
| baseline (old pipeline) | 0.758 | 0.691 | 68% / 81% / 15% |
| bge-m3 vectors only | 0.954 | 0.846 | 81% / 81% / 8% |
| **final: bge-m3 + BM25 0.5 + rewrite + rerank top 12, 256 tokens** | 0.954 | 0.850 | 92% / 69% / 2% |

- The embedding model gives most of the gain.
- BM25 alone separates answerable from unanswerable questions well (AUC 0.94). At equal weight it hurt recall, so the
  weight is 0.5. It helps on exact terms: names, codes, typos.
- Rerank top 20 at 384 tokens cost 1.7 s (over the 1.5 s budget). Top 12 at 256 tokens cost about 0.75 s, same quality.
- The -2.0 threshold was picked on the same 56 questions, so it is provisional. Re-tune with `--sweep` when the corpus
  changes. Differences of 0.02 to 0.03 are noise.

Per-stage latency (idle CPU): rewrite 0-70 ms, query embedding ~100 ms, vector search 5-180 ms, BM25 ~4 ms, fusion
~10 ms, rerank ~0.75 s. The model call then takes 6-35+ s on this CPU.

## Ingestion

`scripts/ingest.py` reads `C:\geosavjet-data\raw\docs` (override with `--docs`): PDF, HTML (tags stripped), txt, md, and
`web/public/data/advisory.json`. Unreadable files are skipped with a message. Titles and URLs come from
`data/sources.json`; unlisted files are indexed with their file name and no URL. Re-runs re-embed only changed files.

Raw documents and `data/index.sqlite` stay out of git. `data/own_docs/*.md` holds texts we wrote ourselves (indexed too).

## Cloudflare export

Run after any change to documents, `own_docs/`, `synonyms.json` or `geo/lexical.py`:

```
C:/geosavjet-venv/Scripts/python.exe backend/scripts/export_web_index.py              # index.bin + vectors.bin
C:/geosavjet-venv/Scripts/python.exe backend/scripts/export_web_index.py --fixtures   # test fixtures, after lexical changes
```

It writes `web/public/geo/index.bin` (chunks, BM25 postings, synonyms, lexical rules, so the TypeScript tokenizer matches
`geo/lexical.py`) and `web/public/geo/vectors.bin` (bge-m3, PCA to 128 dimensions, int8). Own-doc files missing from the
index are embedded during export (needs Ollama).

## Hosting outside the laptop

Options from memory; check current free-tier limits and terms first.

- **Hugging Face Spaces (free CPU Docker):** about 16 GB RAM, slow CPUs, sleeps when idle. Realistic only for a 3B model.
- **Oracle Cloud Always Free (ARM VM):** reported up to 4 cores and 24 GB RAM, enough for a quantised 7B model on CPU.
- **Free hosted LLM API (Google AI Studio, Groq):** add a provider class in `geo/llm.py`; the key stays in the host's
  `.env`. Free tiers may use prompts for improvement, so check terms before sending data.

Whatever the host: keep the cache and rate limit, set `GEO_CORS_ORIGINS`, and rerun the evals after a model change.

## Known limits

- CPU-only 7B model: tens of seconds per model answer.
- The old path (`GEO_HYBRID=0`) uses `nomic-embed-text`, which is mostly English.
- The index holds farming, climate and subsidy documents. Solar, water and business-location questions get the no-data
  line until those sources are indexed. No plant-disease or product documents exist, so "bolesti" questions mostly get
  the no-data line. This is intended: no invented products or doses.
- Rate limit and cache are per process.
