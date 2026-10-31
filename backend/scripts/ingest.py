"""Build / update the GEO search index.

    C:/geosavjet-venv/Scripts/python.exe backend/scripts/ingest.py [--docs DIR]

Needs Ollama running with the embedding model (nomic-embed-text).
"""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from geo import config  # noqa: E402
from geo.ingest import ingest_all  # noqa: E402
from geo.llm import make_provider  # noqa: E402
from geo.store import SqliteVectorStore  # noqa: E402


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--docs", type=Path, default=config.DOCS_DIR)
    args = ap.parse_args()
    llm = make_provider()
    if not llm.ping():
        print("Ollama is not reachable at", config.OLLAMA_URL, file=sys.stderr)
        return 1
    store = SqliteVectorStore(config.DB_PATH)
    ingest_all(args.docs, store, llm, extra_files=[config.ADVISORY_PATH, *sorted(config.OWN_DOCS_DIR.glob('*.md'))])
    return 0


if __name__ == "__main__":
    sys.exit(main())
