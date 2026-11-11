"""Hybrid store: the same SQLite chunks as the old index, plus
  - `emb(chunk_id, model, vec)`: one vector per chunk per embedding model (so models can be compared),
  - `fts`: an FTS5 table (BM25) over folded + stemmed text, rowid = chunk id.
It extends SqliteVectorStore, so the old `search()` still works on `chunks.vec`.
Swap for Postgres (pgvector + tsvector) later without touching the retriever."""
from __future__ import annotations

import json
import sqlite3
from pathlib import Path

import numpy as np

from . import lexical
from .store import Chunk, SqliteVectorStore

TOPIC_BOOST = 0.03


class HybridStore(SqliteVectorStore):
    def __init__(self, path: Path | str, embed_model: str | None = None):
        super().__init__(path)
        self.embed_model = embed_model
        self._db.executescript("""
            CREATE TABLE IF NOT EXISTS emb(chunk_id INTEGER, model TEXT, vec BLOB,
                                           PRIMARY KEY(chunk_id, model));
            CREATE VIRTUAL TABLE IF NOT EXISTS fts USING fts5(body, tokenize='unicode61 remove_diacritics 0');
            CREATE VIRTUAL TABLE IF NOT EXISTS fts_v USING fts5vocab(fts, 'row');
        """)
        self._emb: dict[str, tuple[np.ndarray, np.ndarray]] = {}   # model -> (ids, normalised matrix)
        self._chunk_cache: dict[int, Chunk] = {}
        self._vocab: set[str] | None = None
        self._topic_map: dict[int, list[str]] | None = None

    # -- writes ------------------------------------------------------------------------------
    def add(self, chunks: list[Chunk], vectors: list[list[float]]) -> None:
        cur = self._db.cursor()
        for c, v in zip(chunks, vectors):
            blob = np.asarray(v, dtype=np.float32).tobytes()
            cur.execute("INSERT INTO chunks(doc,title,url,text,topics,vec) VALUES (?,?,?,?,?,?)",
                        (c.doc, c.title, c.url, c.text, json.dumps(c.topics), blob))
            cid = cur.lastrowid
            if self.embed_model:
                cur.execute("INSERT OR REPLACE INTO emb(chunk_id,model,vec) VALUES (?,?,?)",
                            (cid, self.embed_model, blob))
            cur.execute("INSERT INTO fts(rowid, body) VALUES (?,?)", (cid, lexical.index_body(c.text)))
        self._db.commit()
        self._reset()

    def add_vectors(self, model: str, ids: list[int], vectors: list[list[float]]) -> None:
        self._db.executemany(
            "INSERT OR REPLACE INTO emb(chunk_id,model,vec) VALUES (?,?,?)",
            [(i, model, np.asarray(v, dtype=np.float32).tobytes()) for i, v in zip(ids, vectors)])
        self._db.commit()
        self._emb.pop(model, None)

    def delete_doc(self, doc: str) -> None:
        ids = [r[0] for r in self._db.execute("SELECT id FROM chunks WHERE doc=?", (doc,))]
        for i in ids:
            self._db.execute("DELETE FROM fts WHERE rowid=?", (i,))
            self._db.execute("DELETE FROM emb WHERE chunk_id=?", (i,))
        super().delete_doc(doc)
        self._reset()

    def rebuild_fts(self) -> int:
        """(Re)build the FTS table from chunks.text. Returns the number of rows."""
        self._db.execute("DELETE FROM fts")
        rows = self._db.execute("SELECT id,text FROM chunks").fetchall()
        self._db.executemany("INSERT INTO fts(rowid, body) VALUES (?,?)",
                             [(i, lexical.index_body(t)) for i, t in rows])
        self._db.commit()
        self._reset()
        return len(rows)

    def _reset(self) -> None:
        self._emb.clear()
        self._chunk_cache.clear()
        self._vocab = None
        self._topic_map = None
        self._loaded = False

    # -- reads -------------------------------------------------------------------------------
    def models(self) -> list[str]:
        return [r[0] for r in self._db.execute("SELECT DISTINCT model FROM emb")]

    def has_model(self, model: str) -> bool:
        return self._db.execute("SELECT 1 FROM emb WHERE model=? LIMIT 1", (model,)).fetchone() is not None

    def chunks(self, ids: list[int]) -> list[Chunk]:
        out, missing = {}, []
        for i in ids:
            (out.__setitem__(i, self._chunk_cache[i]) if i in self._chunk_cache else missing.append(i))
        if missing:
            q = ",".join("?" * len(missing))
            for r in self._db.execute(f"SELECT id,doc,title,url,text,topics FROM chunks WHERE id IN ({q})", missing):  # nosemgrep: sqlalchemy-execute-raw-query -- only "?" placeholders are formatted in, values are bound parameters
                c = Chunk(id=r[0], doc=r[1], title=r[2], url=r[3], text=r[4], topics=json.loads(r[5] or "[]"))
                self._chunk_cache[c.id] = c
                out[c.id] = c
        return [out[i] for i in ids if i in out]

    def _topics(self) -> dict[int, list[str]]:
        if self._topic_map is None:
            self._topic_map = {r[0]: json.loads(r[1] or "[]")
                               for r in self._db.execute("SELECT id,topics FROM chunks")}
        return self._topic_map

    def _matrix_for(self, model: str) -> tuple[np.ndarray, np.ndarray] | None:
        if model not in self._emb:
            rows = self._db.execute("SELECT chunk_id, vec FROM emb WHERE model=? ORDER BY chunk_id", (model,)).fetchall()
            if not rows:
                return None
            ids = np.array([r[0] for r in rows], dtype=np.int64)
            m = np.vstack([np.frombuffer(r[1], dtype=np.float32) for r in rows])
            n = np.linalg.norm(m, axis=1, keepdims=True)
            self._emb[model] = (ids, m / np.where(n == 0, 1, n))
        return self._emb[model]

    def dense_search(self, model: str, vector: list[float], n: int, topic: str | None = None) -> list[tuple[int, float]]:
        mm = self._matrix_for(model)
        if mm is None:
            return []
        ids, mat = mm
        q = np.asarray(vector, dtype=np.float32)
        norm = np.linalg.norm(q)
        if norm == 0:
            return []
        scores = mat @ (q / norm)
        ranked = scores
        if topic:
            tm = self._topics()
            ranked = scores + np.array([TOPIC_BOOST if topic in tm.get(int(i), ()) else 0.0 for i in ids],
                                       dtype=np.float32)
        order = np.argsort(-ranked)[:n]
        return [(int(ids[i]), float(scores[i])) for i in order]

    def lexical_search(self, terms: list[str], n: int) -> list[tuple[int, float]]:
        """BM25 over the stemmed FTS body. `terms` are already stemmed. Higher score = better."""
        q = lexical.fts_query(terms)
        if not q:
            return []
        try:
            rows = self._db.execute(
                "SELECT rowid, bm25(fts) FROM fts WHERE fts MATCH ? ORDER BY bm25(fts) LIMIT ?", (q, n)).fetchall()
        except sqlite3.OperationalError:
            return []
        return [(int(r[0]), float(-r[1])) for r in rows]

    def vocab(self) -> set[str]:
        """All stemmed terms in the index (for typo correction)."""
        if self._vocab is None:
            self._vocab = {r[0] for r in self._db.execute("SELECT term FROM fts_v")}
        return self._vocab

    def doc_freq(self, term: str) -> int:
        self.vocab()
        r = self._db.execute("SELECT doc FROM fts_v WHERE term=?", (term,)).fetchone()
        return r[0] if r else 0
