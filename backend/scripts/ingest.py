"""Build / update the GEO search index.

    C:/geosavjet-venv/Scripts/python.exe backend/scripts/ingest.py [--docs DIR]

Needs Ollama running with the embedding model (GEO_EMBED_MODEL, default nomic-embed-text).
For the hybrid index use a new file: GEO_EMBED_MODEL=bge-m3 ... ingest.py --hybrid --db backend/data/index_v2.sqlite
(or build it from the existing index without re-reading the PDFs: scripts/reindex.py).
"""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from geo import config  # noqa: E402
from geo.ingest import ingest_all  # noqa: E402
from geo.llm import make_provider  # noqa: E402
from geo.hybrid import HybridStore  # noqa: E402
from geo.store import SqliteVectorStore  # noqa: E402


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--docs", type=Path, default=config.DOCS_DIR)
    ap.add_argument("--db", type=Path, default=config.DB_PATH)
    ap.add_argument("--hybrid", action="store_true",
                    help="write the hybrid index (FTS5 + per-model vectors); use with a NEW --db file")
    args = ap.parse_args()
    llm = make_provider()
    if not llm.ping():
        print("Ollama is not reachable at", config.OLLAMA_URL, file=sys.stderr)
        return 1
    store = HybridStore(args.db, config.EMBED_MODEL) if args.hybrid else SqliteVectorStore(args.db)
    ingest_all(args.docs, store, llm, extra_files=[config.ADVISORY_PATH, *sorted(config.OWN_DOCS_DIR.glob('*.md'))])
    return 0


if __name__ == "__main__":
    sys.exit(main())
