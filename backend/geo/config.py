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
