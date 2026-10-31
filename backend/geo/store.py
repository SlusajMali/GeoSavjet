"""Vector store behind a small interface. v1: SQLite + numpy cosine search.

A Supabase pgvector implementation can replace `SqliteVectorStore` without touching the rest.
"""
from __future__ import annotations

import json
import sqlite3
from dataclasses import dataclass, field
from pathlib import Path
from typing import Protocol

import numpy as np

from .guard import stems


@dataclass
class Chunk:
    doc: str                  # file name
    title: str
    url: str | None
    text: str
    topics: list[str] = field(default_factory=list)
    id: int | None = None


@dataclass
class Hit:
    chunk: Chunk
    score: float          # raw cosine similarity
    matched: int = 0      # how many query word stems occur in the chunk


class VectorStore(Protocol):
    def add(self, chunks: list[Chunk], vectors: list[list[float]]) -> None: ...
    def search(self, vector: list[float], k: int, topic: str | None = None,
               terms: frozenset[str] | None = None) -> list[Hit]: ...
    def delete_doc(self, doc: str) -> None: ...
    def doc_hash(self, doc: str) -> str | None: ...
    def set_doc_hash(self, doc: str, digest: str) -> None: ...
    def count(self) -> int: ...


TOPIC_BOOST = 0.03   # small nudge for documents tagged with the asked topic
TERM_BOOST = 0.04    # per matched query word stem (max 5): nomic-embed-text scores are compressed (0.70-0.78
#                      for almost everything in Bosnian), so exact words must help rank


class SqliteVectorStore:
    def __init__(self, path: Path | str):
        self.path = str(path)
        Path(self.path).parent.mkdir(parents=True, exist_ok=True)
        self._db = sqlite3.connect(self.path, check_same_thread=False)
        self._db.executescript("""
            CREATE TABLE IF NOT EXISTS chunks(
                id INTEGER PRIMARY KEY, doc TEXT, title TEXT, url TEXT, text TEXT,
                topics TEXT, vec BLOB);
            CREATE TABLE IF NOT EXISTS docs(doc TEXT PRIMARY KEY, hash TEXT);
        """)
        self._matrix: np.ndarray | None = None
        self._meta: list[Chunk] = []
        self._stems: list[frozenset[str]] = []
        self._loaded = False

    # -- writes ------------------------------------------------------------------------------
    def add(self, chunks: list[Chunk], vectors: list[list[float]]) -> None:
        rows = [(c.doc, c.title, c.url, c.text, json.dumps(c.topics),
                 np.asarray(v, dtype=np.float32).tobytes()) for c, v in zip(chunks, vectors)]
        self._db.executemany(
            "INSERT INTO chunks(doc,title,url,text,topics,vec) VALUES (?,?,?,?,?,?)", rows)
        self._db.commit()
        self._loaded = False

    def delete_doc(self, doc: str) -> None:
        self._db.execute("DELETE FROM chunks WHERE doc=?", (doc,))
        self._db.execute("DELETE FROM docs WHERE doc=?", (doc,))
        self._db.commit()
        self._loaded = False

    def doc_hash(self, doc: str) -> str | None:
        row = self._db.execute("SELECT hash FROM docs WHERE doc=?", (doc,)).fetchone()
        return row[0] if row else None

    def set_doc_hash(self, doc: str, digest: str) -> None:
        self._db.execute("INSERT OR REPLACE INTO docs(doc,hash) VALUES (?,?)", (doc, digest))
        self._db.commit()

    # -- reads -------------------------------------------------------------------------------
    def _load(self) -> None:
        rows = self._db.execute("SELECT id,doc,title,url,text,topics,vec FROM chunks").fetchall()
        self._meta = [Chunk(id=r[0], doc=r[1], title=r[2], url=r[3], text=r[4],
                            topics=json.loads(r[5] or "[]")) for r in rows]
        self._stems = [stems(c.text) for c in self._meta]
        if rows:
            m = np.vstack([np.frombuffer(r[6], dtype=np.float32) for r in rows])
            norms = np.linalg.norm(m, axis=1, keepdims=True)
            self._matrix = m / np.where(norms == 0, 1, norms)
        else:
            self._matrix = None
        self._loaded = True

    def count(self) -> int:
        return self._db.execute("SELECT COUNT(*) FROM chunks").fetchone()[0]

    def search(self, vector: list[float], k: int, topic: str | None = None,
               terms: frozenset[str] | None = None) -> list[Hit]:
        if not self._loaded:
            self._load()
        if self._matrix is None:
            return []
        q = np.asarray(vector, dtype=np.float32)
        norm = np.linalg.norm(q)
        if norm == 0:
            return []
        scores = self._matrix @ (q / norm)
        if topic:
            boost = np.array([TOPIC_BOOST if topic in c.topics else 0.0 for c in self._meta],
                             dtype=np.float32)
            ranked = scores + boost
        else:
            ranked = scores
        matched = np.zeros(len(self._meta), dtype=np.int32)
        if terms:
            matched = np.array([len(terms & st) for st in self._stems], dtype=np.int32)
            ranked = ranked + TERM_BOOST * np.minimum(matched, 5)
        order = np.argsort(-ranked)[:k]
        # report the raw cosine; ranking used the boosted value
        return [Hit(self._meta[i], float(scores[i]), int(matched[i])) for i in order]
