"""The retrieval pipeline behind GEO's answers (every stage can be switched off):

  question -> rewrite (fold, synonyms, typo repair, optional model multi-query)
           -> dense search (embedding model)  +  lexical search (FTS5 / BM25)
           -> Reciprocal Rank Fusion
           -> cross-encoder rerank of the best ~20
           -> evidence threshold on the rerank score ("no good evidence" -> the no-data line)

It returns the ranked chunks plus the top ids of every stage, for the trace file and the evals."""
from __future__ import annotations

import time
from collections import OrderedDict
from dataclasses import dataclass, field
from typing import Callable

from . import config, lexical
from .hybrid import HybridStore
from .rerank import Reranker
from .rewrite import Rewriter, Rewritten, llm_variants
from .store import Chunk


@dataclass
class RetrievalConfig:
    dense_model: str | None = "bge-m3"     # None = no vector channel
    lexical: bool = True
    rewrite: bool = True
    expand_dense: bool = False             # append English synonym words to the text that is embedded
    llm_rewrite: bool = False
    rerank: bool = True
    candidates: int = 40                   # per channel before fusion
    rerank_top: int = 12
    rrf_k: int = 60
    dense_weight: float = 1.0
    lexical_weight: float = 0.5
    rerank_min: float = -2.0
    final_k: int = 3

    @classmethod
    def from_env(cls) -> "RetrievalConfig":
        return cls(dense_model=config.DENSE_MODEL or None, lexical=config.LEXICAL, rewrite=config.REWRITE,
                   llm_rewrite=config.LLM_REWRITE, rerank=config.RERANK, candidates=config.CANDIDATES,
                   rerank_top=config.RERANK_TOP, rrf_k=config.RRF_K, lexical_weight=config.LEXICAL_WEIGHT, rerank_min=config.RERANK_MIN,
                   final_k=config.TOP_K)


@dataclass
class Candidate:
    chunk: Chunk
    fused: float = 0.0
    dense: float | None = None             # raw cosine
    bm25: float | None = None
    rerank: float | None = None
    matched: int = 0                       # question stems found in the chunk


@dataclass
class Retrieval:
    ranked: list[Candidate]                # final order
    stages: dict[str, list[int]] = field(default_factory=dict)       # stage -> top chunk ids
    evidence: float | None = None          # best rerank logit (None when rerank is off)
    evidence_ok: bool = False
    usable: list[Candidate] = field(default_factory=list)            # what may go to the model
    timings_ms: dict[str, int] = field(default_factory=dict)
    rewritten: Rewritten | None = None


def rrf(lists: list[tuple[list[int], float]], k: int = 60) -> dict[int, float]:
    """Reciprocal Rank Fusion. `lists` = [(ranked ids, weight)]. score(id) = sum weight / (k + rank), rank from 1."""
    out: dict[int, float] = {}
    for ids, w in lists:
        for rank, cid in enumerate(ids, 1):
            out[cid] = out.get(cid, 0.0) + w / (k + rank)
    return out


class Retriever:
    def __init__(self, store: HybridStore, embed: Callable[[str], list[float]] | None, cfg: RetrievalConfig,
                 reranker: Reranker | None = None, rewriter: Rewriter | None = None, llm=None):
        self.store, self.embed, self.cfg = store, embed, cfg
        self.reranker, self.llm = reranker, llm
        self.rewriter = rewriter or Rewriter()
        self._qcache: OrderedDict[tuple[str, str], list[float]] = OrderedDict()

    def _embed(self, text: str) -> list[float]:
        key = (self.cfg.dense_model or "", text)
        if key not in self._qcache:
            self._qcache[key] = self.embed(text)
            if len(self._qcache) > 256:
                self._qcache.popitem(last=False)
        return self._qcache[key]

    def retrieve(self, question: str, topic: str | None = None, depth: int | None = None) -> Retrieval:
        cfg, t = self.cfg, {}
        t0 = time.perf_counter()

        def lap(name: str, since: float) -> float:
            now = time.perf_counter()
            t[name] = round((now - since) * 1000)
            return now

        # 1. rewrite ------------------------------------------------------------------------
        if cfg.rewrite:
            vocab = self.store.vocab()
            rw = self.rewriter.rewrite(question, vocab, self.store.doc_freq, cfg.expand_dense)
        else:
            base = list(dict.fromkeys(lexical.stemmed(question)))
            rw = Rewritten(question, base, base, dense_text=question)
        if cfg.llm_rewrite and self.llm is not None:
            rw.variants = llm_variants(self.llm, question)
        now = lap("rewrite", t0)

        # 2. channels -----------------------------------------------------------------------
        queries = [(rw.dense_text, rw.terms, 1.0)] + [(v, list(dict.fromkeys(lexical.stemmed(v))), 0.5)
                                                       for v in rw.variants]
        lists: list[tuple[list[int], float]] = []
        dense_cos: dict[int, float] = {}
        bm25: dict[int, float] = {}
        stages: dict[str, list[int]] = {}
        use_dense = bool(cfg.dense_model and self.embed and self.store.has_model(cfg.dense_model))
        for qi, (dtext, terms, w) in enumerate(queries):
            if use_dense:
                s0 = time.perf_counter()
                vec = self._embed(dtext)
                s1 = time.perf_counter()
                res = self.store.dense_search(cfg.dense_model, vec, cfg.candidates, topic)
                t["embed"] = t.get("embed", 0) + round((s1 - s0) * 1000)
                t["dense"] = t.get("dense", 0) + round((time.perf_counter() - s1) * 1000)
                lists.append(([i for i, _ in res], w * cfg.dense_weight))
                for i, s in res:
                    dense_cos.setdefault(i, s)
                if qi == 0:
                    stages["dense"] = [i for i, _ in res[:10]]
            if cfg.lexical:
                s0 = time.perf_counter()
                res = self.store.lexical_search(terms, cfg.candidates)
                t["lexical"] = t.get("lexical", 0) + round((time.perf_counter() - s0) * 1000)
                lists.append(([i for i, _ in res], w * cfg.lexical_weight))
                for i, s in res:
                    bm25.setdefault(i, s)
                if qi == 0:
                    stages["lexical"] = [i for i, _ in res[:10]]

        # 3. fusion -------------------------------------------------------------------------
        s0 = time.perf_counter()
        fused = rrf(lists, cfg.rrf_k)
        order = sorted(fused, key=lambda i: -fused[i])
        keep = order[: max(cfg.rerank_top, depth or 0)] if cfg.rerank else order[: max(depth or 0, cfg.final_k, 10)]
        stages["fused"] = order[:10]
        chunks = {c.id: c for c in self.store.chunks(keep)}
        cands = [Candidate(chunks[i], fused[i], dense_cos.get(i), bm25.get(i)) for i in keep if i in chunks]
        qstems = set(rw.base_terms) | set(rw.corrections.values())
        for c in cands:
            c.matched = len(qstems & set(lexical.stemmed(c.chunk.text)))
        lap("fuse", s0)

        # 4. rerank -------------------------------------------------------------------------
        evidence = None
        if cfg.rerank and self.reranker and cands:
            s0 = time.perf_counter()
            head = cands[: cfg.rerank_top]
            scores = self.reranker.score(question, [c.chunk.text for c in head])
            for c, sc in zip(head, scores):
                c.rerank = sc
            head.sort(key=lambda c: -(c.rerank or 0))
            cands = head + cands[cfg.rerank_top:]
            evidence = head[0].rerank
            stages["rerank"] = [c.chunk.id for c in head[:10]]
            lap("rerank", s0)

        # 5. evidence threshold ---------------------------------------------------------------
        if evidence is not None:
            usable = [c for c in cands if c.rerank is not None and c.rerank >= cfg.rerank_min][: cfg.final_k]
        else:
            # no cross-encoder: need at least two of the question's own word stems in the chunk (old rule)
            need = min(2, len(qstems))
            usable = [c for c in cands if c.matched >= need][: cfg.final_k]
        t["total"] = round((time.perf_counter() - t0) * 1000)
        return Retrieval(cands, stages, evidence, bool(usable), usable, t, rw)
