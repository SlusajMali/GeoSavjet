"""Build the hybrid index (index_v2.sqlite) FROM the existing index: same chunks and chunk ids, so no PDF is
read again. Adds the FTS5 BM25 table and the vectors of every requested embedding model.
The source index is only read, never changed.

    C:/geosavjet-venv/Scripts/python.exe backend/scripts/reindex.py --models nomic-embed-text,bge-m3

Resumable: chunks that already have a vector for a model are skipped. bge-m3 takes about an hour on a laptop CPU.
"""
import argparse
import sqlite3
import sys
import time
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from geo import config  # noqa: E402
from geo.hybrid import HybridStore  # noqa: E402
from geo.llm import OllamaProvider  # noqa: E402


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", type=Path, default=config.DB_PATH)
    ap.add_argument("--dst", type=Path, default=config.DATA_DIR / "index_v2.sqlite")
    ap.add_argument("--models", default="nomic-embed-text,bge-m3")
    ap.add_argument("--batch", type=int, default=16)
    ap.add_argument("--fts-only", action="store_true",
                    help="only rebuild the BM25 table (after changing geo/lexical.py); no embedding")
    args = ap.parse_args()
    if args.fts_only:
        print("FTS5 rows:", HybridStore(args.dst).rebuild_fts())
        return 0
    if args.src.resolve() == args.dst.resolve():
        print("--src and --dst must differ: the old index stays intact", file=sys.stderr)
        return 1

    dst = HybridStore(args.dst)
    if dst.count() == 0:
        src = sqlite3.connect(f"file:{args.src.as_posix()}?mode=ro", uri=True)
        rows = src.execute("SELECT id,doc,title,url,text,topics,vec FROM chunks ORDER BY id").fetchall()
        dst._db.executemany("INSERT INTO chunks(id,doc,title,url,text,topics,vec) VALUES (?,?,?,?,?,?,?)", rows)
        dst._db.executemany("INSERT OR REPLACE INTO docs(doc,hash) VALUES (?,?)",
                            src.execute("SELECT doc,hash FROM docs").fetchall())
        # the old vectors are nomic-embed-text vectors: keep them under that name, no re-embedding needed
        dst._db.executemany("INSERT OR REPLACE INTO emb(chunk_id,model,vec) VALUES (?,?,?)",
                            [(r[0], "nomic-embed-text", r[6]) for r in rows])
        dst._db.commit()
        print(f"copied {len(rows)} chunks from {args.src}")
    n = dst.rebuild_fts()
    print(f"FTS5 rows: {n}")

    for model in [m.strip() for m in args.models.split(",") if m.strip()]:
        todo = [r for r in dst._db.execute(
            "SELECT id,text FROM chunks WHERE id NOT IN (SELECT chunk_id FROM emb WHERE model=?) ORDER BY id", (model,))]
        print(f"{model}: {len(todo)} chunks to embed")
        if not todo:
            continue
        llm = OllamaProvider(embed_model=model)
        t0 = time.time()
        for i in range(0, len(todo), args.batch):
            part = todo[i:i + args.batch]
            vecs = llm.embed([t for _, t in part], kind="document")
            dst.add_vectors(model, [c for c, _ in part], vecs)
            done = i + len(part)
            if (i // args.batch) % 10 == 0 or done == len(todo):
                rate = done / (time.time() - t0)
                print(f"  {model}: {done}/{len(todo)}  {rate:.1f} chunks/s  eta {(len(todo) - done) / rate / 60:.0f} min", flush=True)
    print("done:", dst.models(), dst.count(), "chunks")
    return 0


if __name__ == "__main__":
    sys.exit(main())
