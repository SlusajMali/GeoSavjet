"""Settings. Everything can be overridden with environment variables (GEO_*). No keys live here."""
import os
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BACKEND_DIR / "data"

DOCS_DIR = Path(os.environ.get("GEO_DOCS_DIR", r"C:\geosavjet-data\raw\docs"))
DB_PATH = Path(os.environ.get("GEO_DB_PATH", str(DATA_DIR / "index.sqlite")))
SOURCES_PATH = Path(os.environ.get("GEO_SOURCES_PATH", str(DATA_DIR / "sources.json")))
TRACE_PATH = Path(os.environ.get("GEO_TRACE_PATH", str(DATA_DIR / "trace.jsonl")))
ADVISORY_PATH = Path(os.environ.get(
    "GEO_ADVISORY_PATH", str(BACKEND_DIR.parent / "web" / "public" / "data" / "advisory.json")))

OWN_DOCS_DIR = DATA_DIR / "own_docs"   # texts we wrote ourselves (small, in git)

OLLAMA_URL = os.environ.get("GEO_OLLAMA_URL", "http://127.0.0.1:11434")
CHAT_MODEL = os.environ.get("GEO_CHAT_MODEL", "qwen2.5:7b-instruct")
EMBED_MODEL = os.environ.get("GEO_EMBED_MODEL", "nomic-embed-text")

CHUNK_CHARS = 800
CHUNK_OVERLAP = 150

TOP_K = int(os.environ.get("GEO_TOP_K", "3"))
# Minimum cosine for a chunk to count as relevant. nomic-embed-text on Bosnian text gives 0.70-0.78 for
# almost any chunk, so the real relevance test is the word-stem match in rag.py; this is only a floor.
MIN_CHUNK_SCORE = float(os.environ.get("GEO_MIN_CHUNK_SCORE", "0.60"))
# Questions with no agriculture keyword must reach this score against the corpus to be answered.
OFFTOPIC_SCORE = float(os.environ.get("GEO_OFFTOPIC_SCORE", "0.80"))

MAX_QUESTION_CHARS = 500
MAX_ANSWER_TOKENS = int(os.environ.get("GEO_MAX_ANSWER_TOKENS", "220"))
CHAT_TIMEOUT_S = float(os.environ.get("GEO_CHAT_TIMEOUT_S", "240"))

CACHE_SIZE = 500
CACHE_TTL_S = 3600
RATE_LIMIT_PER_MIN = int(os.environ.get("GEO_RATE_LIMIT_PER_MIN", "12"))
TRUST_PROXY = os.environ.get("GEO_TRUST_PROXY", "0") == "1"
# The CPU runs one generation at a time; more parallel calls only make everyone slower.
MAX_PARALLEL_MODEL_CALLS = int(os.environ.get("GEO_MAX_PARALLEL", "1"))
CORS_ORIGINS = [o for o in os.environ.get(
    "GEO_CORS_ORIGINS", "http://127.0.0.1:5173,http://localhost:5173").split(",") if o]

# -- retrieval pipeline (hybrid search -> rerank -> evidence threshold). Every stage can be switched off. ------
def _flag(name: str, default: str) -> bool:
    return os.environ.get(name, default).lower() in ("1", "true", "yes", "on")


HYBRID = _flag("GEO_HYBRID", "1")              # use the hybrid pipeline when the index supports it (HybridStore)
HYBRID_DB_PATH = Path(os.environ.get("GEO_HYBRID_DB_PATH", str(DATA_DIR / "index_v2.sqlite")))
DENSE_MODEL = os.environ.get("GEO_DENSE_MODEL", "bge-m3")   # which per-model vectors of the hybrid index to search
LEXICAL = _flag("GEO_LEXICAL", "1")            # FTS5 / BM25 channel
REWRITE = _flag("GEO_REWRITE", "1")            # deterministic normalisation + synonym expansion
LLM_REWRITE = _flag("GEO_LLM_REWRITE", "0")    # extra qwen multi-query rewrite (slow; off unless it measurably helps)
RERANK = _flag("GEO_RERANK", "1")
RERANK_MODEL = os.environ.get("GEO_RERANK_MODEL", "mmarco-mminilm")
MODELS_DIR = DATA_DIR / "models"
SYNONYMS_PATH = Path(os.environ.get("GEO_SYNONYMS_PATH", str(DATA_DIR / "synonyms.json")))
CANDIDATES = int(os.environ.get("GEO_CANDIDATES", "40"))       # per channel before fusion
RERANK_TOP = int(os.environ.get("GEO_RERANK_TOP", "12"))       # fused candidates the cross-encoder reads (20 cost 1.7 s)
RERANK_MAXLEN = int(os.environ.get("GEO_RERANK_MAXLEN", "256"))  # tokens per question+chunk pair
LEXICAL_WEIGHT = float(os.environ.get("GEO_LEXICAL_WEIGHT", "0.5"))  # RRF weight of BM25 vs 1.0 for vectors
RRF_K = int(os.environ.get("GEO_RRF_K", "60"))
# Weak-evidence threshold on the cross-encoder logit: best chunk below it -> "no data" line, no model call.
RERANK_MIN = float(os.environ.get("GEO_RERANK_MIN", "-2.0"))
