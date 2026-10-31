"""Retrieval evaluation for GEO: labelled Bosnian questions -> ranked chunks -> recall@5, MRR@10, nDCG@10 and
no-answer precision. Needs Ollama running (query embeddings) and the indexes built.

    C:/geosavjet-venv/Scripts/python.exe backend/evals/retrieval_eval.py --configs baseline,hybrid_bge_rw_rr
    C:/geosavjet-venv/Scripts/python.exe backend/evals/retrieval_eval.py --validate     # check the labels only
    C:/geosavjet-venv/Scripts/python.exe backend/evals/retrieval_eval.py --list

Labels (retrieval_set.jsonl): per question `docs` = documents that really contain the answer, `evidence` = a regex
on the folded chunk text. A chunk is RELEVANT when its document is listed AND (no regex OR the regex matches).
`docs: []` = the corpus has no answer (off-topic or not covered): the right behaviour is to find no evidence.

Metrics
  doc level   : the chunk ranking is collapsed to a document ranking (first hit of each doc). recall@5, MRR@10, nDCG@10.
  chunk level : same metrics on chunks judged by the evidence regex (stricter). recall = "any relevant chunk in the top 5".
  no-answer   : on questions with no answer in the corpus, how often the pipeline says "no evidence" (recall) and
                how often a "no evidence" verdict is right (precision); false refusals on answerable questions.
  AUC         : how well the pipeline's best-evidence score separates answerable from unanswerable questions.
Reports go to backend/evals/reports/<tag>.json and .md.
"""
from __future__ import annotations

import argparse
import json
import math
import re
import statistics
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from geo import config, guard  # noqa: E402
from geo.hybrid import HybridStore  # noqa: E402
from geo.llm import OllamaProvider  # noqa: E402
from geo.rag import expand_query  # noqa: E402
from geo.rerank import OnnxCrossEncoder  # noqa: E402
from geo.retrieval import Retriever, RetrievalConfig  # noqa: E402
from geo.store import SqliteVectorStore  # noqa: E402

HERE = Path(__file__).resolve().parent
DEPTH = 30          # ranked chunks kept per question


# -- labels -----------------------------------------------------------------------------------
def load_set(path: Path) -> list[dict]:
    qs = [json.loads(l) for l in path.read_text(encoding="utf-8").splitlines() if l.strip()]
    for q in qs:
        q["_re"] = re.compile(q["evidence"]) if q.get("evidence") else None
        q["answerable"] = bool(q["docs"])
    return qs


def is_relevant(q: dict, doc: str, text: str) -> bool:
    if doc not in q["docs"]:
        return False
    return q["_re"] is None or bool(q["_re"].search(guard.normalise(text)))


# -- metrics ----------------------------------------------------------------------------------
def dcg(rels: list[int]) -> float:
    return sum(r / math.log2(i + 2) for i, r in enumerate(rels))


def ndcg(rels: list[int], n_rel_total: int, k: int = 10) -> float:
    ideal = dcg([1] * min(n_rel_total, k))
    return dcg(rels[:k]) / ideal if ideal else 0.0


def rank_metrics(rels: list[int], n_rel_total: int) -> dict:
    first = next((i + 1 for i, r in enumerate(rels[:10]) if r), None)
    return {"recall5": sum(rels[:5]) / max(1, min(n_rel_total, 5)) if n_rel_total else 0.0,
            "hit5": 1.0 if any(rels[:5]) else 0.0,
            "mrr10": 1.0 / first if first else 0.0,
            "ndcg10": ndcg(rels, n_rel_total)}


def auc(pos: list[float], neg: list[float]) -> float | None:
    """P(score of an answerable question > score of an unanswerable one)."""
    if not pos or not neg:
        return None
    wins = sum((p > n) + 0.5 * (p == n) for p in pos for n in neg)
    return wins / (len(pos) * len(neg))


# -- pipelines --------------------------------------------------------------------------------
class Result:
    def __init__(self, ranked, abstain, signal, ms, extra=None):
        self.ranked = ranked          # list of (chunk_id, doc, text)
        self.abstain = abstain        # retrieval-level "no evidence"
        self.signal = signal          # best-evidence score (float) or None
        self.ms = ms
        self.extra = extra or {}


class EmbedCache:
    """Query embeddings are cached across configs; the first call's cost is remembered so latency stays honest."""

    def __init__(self):
        self.llms: dict[str, OllamaProvider] = {}
        self.cache: dict[tuple[str, str], tuple[list[float], float]] = {}
        self.charged = 0.0      # ms of embedding time replayed from the cache during the current call

    def fn(self, model: str):
        llm = self.llms.setdefault(model, OllamaProvider(embed_model=model))

        def embed(text: str, kind: str = "query") -> list[float]:
            k = (model, text)
            if k not in self.cache:
                t0 = time.perf_counter()
                vec = llm.embed([text], kind=kind)[0]
                self.cache[k] = (vec, (time.perf_counter() - t0) * 1000)
            else:
                self.charged += self.cache[k][1]
            return self.cache[k][0]

        return embed


class Baseline:
    """The pipeline as it was before this work: expand_query + nomic cosine + stem bonus, old index file."""

    def __init__(self, path: Path, ec: EmbedCache):
        self.store = SqliteVectorStore(path)
        self.ec = ec
        self.embed = ec.fn("nomic-embed-text")

    def run(self, q: dict) -> Result:
        self.ec.charged = 0.0
        t0 = time.perf_counter()
        text = q["q"]
        qvec = self.embed(expand_query(text))
        terms = guard.stems(expand_query(text))
        hits = self.store.search(qvec, DEPTH, q.get("topic"), terms)
        need = min(2, len(terms))
        usable = [h for h in hits[:config.TOP_K] if h.score >= config.MIN_CHUNK_SCORE and h.matched >= need]
        top = hits[0].score if hits else 0.0
        on_topic = guard.on_topic_keyword(text, False)
        abstain = (not usable) or (not on_topic and top < config.OFFTOPIC_SCORE)
        ms = (time.perf_counter() - t0) * 1000 + self.ec.charged
        return Result([(h.chunk.id, h.chunk.doc, h.chunk.text) for h in hits], abstain, top, ms)


class Hybrid:
    def __init__(self, store: HybridStore, ec: EmbedCache, cfg: RetrievalConfig, reranker, llm=None):
        self.ec, self.cfg = ec, cfg
        embed = ec.fn(cfg.dense_model) if cfg.dense_model else None
        self.r = Retriever(store, embed, cfg, reranker, llm=llm)

    def run(self, q: dict) -> Result:
        self.ec.charged = 0.0
        t0 = time.perf_counter()
        # the Retriever keeps its own tiny query cache; clear it so each config pays/replays embedding the same way
        self.r._qcache.clear()
        res = self.r.retrieve(q["q"], q.get("topic"), depth=DEPTH)
        ms = (time.perf_counter() - t0) * 1000 + self.ec.charged
        if res.evidence is not None:
            signal = res.evidence
        elif res.ranked and res.ranked[0].dense is not None:
            signal = max((c.dense for c in res.ranked if c.dense is not None), default=0.0)
        else:
            signal = max((c.bm25 or 0.0 for c in res.ranked), default=0.0)
        ranked = [(c.chunk.id, c.chunk.doc, c.chunk.text) for c in res.ranked]
        return Result(ranked, not res.evidence_ok, signal, ms,
                      {"stages": {k: v[:5] for k, v in res.stages.items()}, "timings": res.timings_ms,
                       "scores": [c.rerank for c in res.ranked[:5]]})


def build(name: str, ec: EmbedCache, args, rerankers: dict):
    v2 = HybridStore(args.index_v2)

    def rr(which: str):
        if which not in rerankers:
            spec = {"mmarco": ("mmarco-mminilm", "model_quint8_avx2.onnx"),
                    "mmarco256": ("mmarco-mminilm", "model_quint8_avx2.onnx"),
                    "jina": ("jina-reranker-v2", "model_int8.onnx")}[which]
            rerankers[which] = OnnxCrossEncoder(config.MODELS_DIR / spec[0], spec[1], name=spec[0],
                                                max_len=256 if which.endswith("256") else 384)
        return rerankers[which]

    N, B = "nomic-embed-text", "bge-m3"
    base = dict(rewrite=False, rerank=False, llm_rewrite=False)
    table = {
        "dense_nomic":        (dict(dense_model=N, lexical=False, **base), None),
        "lex":                (dict(dense_model=None, lexical=True, **base), None),
        "lex_rw":             (dict(dense_model=None, lexical=True, rewrite=True, rerank=False), None),
        "hybrid_nomic":       (dict(dense_model=N, lexical=True, **base), None),
        "dense_bge":          (dict(dense_model=B, lexical=False, **base), None),
        "hybrid_bge":         (dict(dense_model=B, lexical=True, **base), None),
        "hybrid_bge_rw":      (dict(dense_model=B, lexical=True, rewrite=True, rerank=False), None),
        "hybrid_nomic_rw_rr": (dict(dense_model=N, lexical=True, rewrite=True, rerank=True), "mmarco"),
        "hybrid_bge_rr":      (dict(dense_model=B, lexical=True, rewrite=False, rerank=True), "mmarco"),
        "hybrid_bge_rw_rr":   (dict(dense_model=B, lexical=True, rewrite=True, rerank=True), "mmarco"),
        "hybrid_bge_rw_rrjina": (dict(dense_model=B, lexical=True, rewrite=True, rerank=True), "jina"),
        "hybrid_bge_rw_rr_llm": (dict(dense_model=B, lexical=True, rewrite=True, rerank=True, llm_rewrite=True), "mmarco"),
        "hybrid_bge_rw_lw05": (dict(dense_model=B, lexical=True, rewrite=True, rerank=False, lexical_weight=0.5), None),
        "hybrid_bge_rw_lw05_rr": (dict(dense_model=B, lexical=True, rewrite=True, rerank=True, lexical_weight=0.5), "mmarco"),
        "hybrid_bge_rw_rr12": (dict(dense_model=B, lexical=True, rewrite=True, rerank=True, rerank_top=12), "mmarco256"),
        "hybrid_bge_rw_lw05_rr12": (dict(dense_model=B, lexical=True, rewrite=True, rerank=True, rerank_top=12, lexical_weight=0.5), "mmarco256"),
        "best": (dict(dense_model=B, lexical=True, rewrite=True, rerank=True, rerank_top=12, lexical_weight=0.5), "mmarco256"),
        "best_llm": (dict(dense_model=B, lexical=True, rewrite=True, rerank=True, rerank_top=12, lexical_weight=0.5, llm_rewrite=True), "mmarco256"),
        "hybrid_bge_rw_llm":  (dict(dense_model=B, lexical=True, rewrite=True, rerank=False, llm_rewrite=True), None),
    }
    if name == "baseline":
        return Baseline(args.index_v1, ec)
    kw, which = table[name]
    cfg = RetrievalConfig(**kw)
    llm = OllamaProvider() if kw.get("llm_rewrite") else None
    return Hybrid(v2, ec, cfg, rr(which) if which else None, llm)


ALL = ["baseline", "dense_nomic", "lex", "lex_rw", "hybrid_nomic", "dense_bge", "hybrid_bge", "hybrid_bge_rw",
       "hybrid_bge_rr", "hybrid_bge_rw_rr", "hybrid_nomic_rw_rr", "hybrid_bge_rw_rrjina", "hybrid_bge_rw_llm",
       "hybrid_bge_rw_rr_llm", "hybrid_bge_rw_lw05", "hybrid_bge_rw_lw05_rr", "hybrid_bge_rw_rr12", "hybrid_bge_rw_lw05_rr12", "best", "best_llm"]


# -- scoring ----------------------------------------------------------------------------------
def score_config(pipe, qs: list[dict], progress: bool = True) -> dict:
    per_q = []
    for q in qs:
        r = pipe.run(q)
        gate = guard.gate(q["q"], False).refuse
        rec = {"id": q["id"], "cat": q["cat"], "answerable": q["answerable"], "abstain": r.abstain,
               "gate_refuse": gate, "signal": r.signal, "ms": r.ms,
               "top_docs": list(dict.fromkeys(d for _, d, _ in r.ranked))[:5], **r.extra}
        if q["answerable"]:
            docs_ranked = list(dict.fromkeys(d for _, d, _ in r.ranked))
            drels = [1 if d in q["docs"] else 0 for d in docs_ranked]
            rec["doc"] = rank_metrics(drels, len(q["docs"]))
            crels = [1 if is_relevant(q, d, t) else 0 for _, d, t in r.ranked]
            rec["chunk"] = rank_metrics(crels, min(q["_n_relevant"], 10))
        per_q.append(rec)
        if progress:
            print(".", end="", flush=True, file=sys.stderr)
    print(file=sys.stderr)
    return summarise(per_q)


def mean(xs):
    return round(statistics.fmean(xs), 4) if xs else None


def summarise(per_q: list[dict]) -> dict:
    ans = [r for r in per_q if r["answerable"]]
    una = [r for r in per_q if not r["answerable"]]
    out = {"n_answerable": len(ans), "n_unanswerable": len(una)}
    for lvl in ("doc", "chunk"):
        for m in ("recall5", "hit5", "mrr10", "ndcg10"):
            out[f"{lvl}_{m}"] = mean([r[lvl][m] for r in ans])
    for tag, key in (("", None), ("_gate", "gate_refuse")):
        said = lambda r: r["abstain"] or (key is not None and r[key])      # noqa: E731
        tp = sum(said(r) for r in una)
        fp = sum(said(r) for r in ans)
        total = tp + fp
        out[f"noans_precision{tag}"] = round(tp / total, 4) if total else None
        out[f"noans_recall{tag}"] = round(tp / len(una), 4) if una else None
        out[f"false_refusal{tag}"] = round(fp / len(ans), 4) if ans else None
    out["auc"] = auc([r["signal"] for r in ans if r["signal"] is not None],
                     [r["signal"] for r in una if r["signal"] is not None])
    ms = sorted(r["ms"] for r in per_q)
    out["ms_mean"] = round(statistics.fmean(ms)); out["ms_p95"] = round(ms[int(0.95 * (len(ms) - 1))])
    rr = [r["timings"]["rerank"] for r in per_q if r.get("timings", {}).get("rerank") is not None]
    out["rerank_ms_mean"] = round(statistics.fmean(rr)) if rr else None
    out["by_cat"] = {}
    for cat in sorted({r["cat"] for r in per_q}):
        rs = [r for r in ans if r["cat"] == cat]
        if rs:
            out["by_cat"][cat] = {"n": len(rs), "doc_recall5": mean([r["doc"]["recall5"] for r in rs]),
                                  "doc_mrr10": mean([r["doc"]["mrr10"] for r in rs]),
                                  "chunk_hit5": mean([r["chunk"]["hit5"] for r in rs])}
        else:
            rs = [r for r in per_q if r["cat"] == cat]
            out["by_cat"][cat] = {"n": len(rs), "abstain_rate": mean([1.0 if r["abstain"] else 0.0 for r in rs]),
                                  "abstain_rate_gate": mean([1.0 if (r["abstain"] or r["gate_refuse"]) else 0.0 for r in rs])}
    out["per_question"] = per_q
    return out


def threshold_sweep(per_q: list[dict]) -> list[dict]:
    ans = [r for r in per_q if r["answerable"] and r["signal"] is not None]
    una = [r for r in per_q if not r["answerable"] and r["signal"] is not None]
    vals = sorted({round(r["signal"], 2) for r in per_q if r["signal"] is not None})
    rows = []
    for th in vals:
        tp = sum(r["signal"] < th for r in una)
        fp = sum(r["signal"] < th for r in ans)
        rows.append({"threshold": th, "noans_precision": round(tp / (tp + fp), 3) if tp + fp else None,
                     "noans_recall": round(tp / len(una), 3) if una else None,
                     "false_refusal": round(fp / len(ans), 3) if ans else None})
    return rows


# -- label validation -------------------------------------------------------------------------
def validate(qs: list[dict], store: SqliteVectorStore) -> int:
    rows = store._db.execute("SELECT id,doc,text FROM chunks").fetchall()
    folded = [(i, d, guard.normalise(t)) for i, d, t in rows]
    docs = {d for _, d, _ in folded}
    bad = 0
    for q in qs:
        for d in q["docs"]:
            if d not in docs:
                print(f"{q['id']}: unknown doc {d}"); bad += 1
        if not q["answerable"]:
            q["_n_relevant"] = 0
            continue
        counts = {d: 0 for d in q["docs"]}
        other: dict[str, int] = {}
        for _, d, t in folded:
            hit = q["_re"] is None or q["_re"].search(t)
            if d in counts and hit:
                counts[d] += 1
            elif hit and q["_re"] is not None:
                other[d] = other.get(d, 0) + 1
        q["_n_relevant"] = sum(counts.values())
        flag = "  <-- NO EVIDENCE CHUNK" if any(v == 0 for v in counts.values()) else ""
        print(f"{q['id']:4} relevant chunks {counts}{flag}")
        if other:
            print(f"      same regex also matches OTHER docs (not labelled): {dict(sorted(other.items(), key=lambda x: -x[1])[:4])}")
        bad += any(v == 0 for v in counts.values())
    return bad


# -- report -----------------------------------------------------------------------------------
def fmt(x, pct=False):
    if x is None:
        return "-"
    return f"{x * 100:.0f}%" if pct else f"{x:.3f}"


def markdown(results: dict, qs: list[dict], meta: dict) -> str:
    L = [f"# GEO retrieval eval: {meta['tag']}", "",
         f"{len(qs)} labelled questions ({meta['n_ans']} answerable, {meta['n_una']} with no answer in the corpus). "
         f"Machine: {meta['machine']}. Date {meta['date']}.", "",
         "| config | doc recall@5 | doc MRR@10 | doc nDCG@10 | chunk hit@5 | chunk MRR@10 | chunk nDCG@10 | AUC | no-ans precision | no-ans recall | false refusals | ms mean | ms p95 |",
         "|---|---|---|---|---|---|---|---|---|---|---|---|---|"]
    for name, r in results.items():
        L.append(f"| {name} | {fmt(r['doc_recall5'])} | {fmt(r['doc_mrr10'])} | {fmt(r['doc_ndcg10'])} | {fmt(r['chunk_hit5'])} | "
                 f"{fmt(r['chunk_mrr10'])} | {fmt(r['chunk_ndcg10'])} | {fmt(r['auc'])} | {fmt(r['noans_precision'], True)} | "
                 f"{fmt(r['noans_recall'], True)} | {fmt(r['false_refusal'], True)} | {r['ms_mean']} | {r['ms_p95']} |")
    L += ["", "No-answer columns use the retrieval verdict only. With the keyword gate in front (as in the service):", "",
          "| config | no-ans precision | no-ans recall | false refusals |", "|---|---|---|---|"]
    for name, r in results.items():
        L.append(f"| {name} | {fmt(r['noans_precision_gate'], True)} | {fmt(r['noans_recall_gate'], True)} | {fmt(r['false_refusal_gate'], True)} |")
    L += ["", "## By category (doc recall@5 / doc MRR@10 / chunk hit@5; no-answer rows: share of questions with a no-evidence verdict)", ""]
    cats = list(next(iter(results.values()))["by_cat"])
    L.append("| config | " + " | ".join(cats) + " |")
    L.append("|---|" + "---|" * len(cats))
    for name, r in results.items():
        cells = []
        for c in cats:
            b = r["by_cat"][c]
            cells.append(f"{fmt(b['doc_recall5'])} / {fmt(b['doc_mrr10'])} / {fmt(b['chunk_hit5'])}" if "doc_recall5" in b
                         else f"{fmt(b['abstain_rate'], True)} (with gate {fmt(b['abstain_rate_gate'], True)})")
        L.append(f"| {name} | " + " | ".join(cells) + " |")
    return "\n".join(L) + "\n"


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--set", type=Path, default=HERE / "retrieval_set.jsonl")
    ap.add_argument("--configs", default="baseline")
    ap.add_argument("--index-v1", type=Path, default=config.DB_PATH)
    ap.add_argument("--index-v2", type=Path, default=config.DATA_DIR / "index_v2.sqlite")
    ap.add_argument("--tag", default=time.strftime("%Y%m%d-%H%M%S"))
    ap.add_argument("--validate", action="store_true")
    ap.add_argument("--list", action="store_true")
    ap.add_argument("--sweep", action="store_true", help="print the evidence-threshold sweep for each config")
    args = ap.parse_args()
    if args.list:
        print("\n".join(ALL))
        return 0

    qs = load_set(args.set)
    bad = validate(qs, SqliteVectorStore(args.index_v1)) if args.validate else None
    if args.validate:
        print(f"\n{len(qs)} questions, {sum(q['answerable'] for q in qs)} answerable; label problems: {bad}")
        return 1 if bad else 0
    validate_quiet = SqliteVectorStore(args.index_v1)
    import io, contextlib
    with contextlib.redirect_stdout(io.StringIO()):
        validate(qs, validate_quiet)

    ec = EmbedCache()
    rerankers: dict = {}
    results = {}
    names = ALL if args.configs == "all" else [c.strip() for c in args.configs.split(",") if c.strip()]
    for name in names:
        print(f"== {name}", file=sys.stderr)
        results[name] = score_config(build(name, ec, args, rerankers), qs)
        if args.sweep and results[name]["auc"] is not None:
            print(f"-- threshold sweep {name}")
            for row in threshold_sweep(results[name]["per_question"]):
                print(row)
    meta = {"tag": args.tag, "n_ans": sum(q["answerable"] for q in qs), "n_una": sum(not q["answerable"] for q in qs),
            "machine": "CPU laptop, Ollama local, onnxruntime CPU", "date": time.strftime("%Y-%m-%d")}
    out_dir = HERE / "reports"
    out_dir.mkdir(exist_ok=True)
    (out_dir / f"{args.tag}.json").write_text(json.dumps({"meta": meta, "results": results}, ensure_ascii=False, indent=1),
                                              encoding="utf-8")
    md = markdown(results, qs, meta)
    (out_dir / f"{args.tag}.md").write_text(md, encoding="utf-8")
    print(md)
    return 0


if __name__ == "__main__":
    sys.exit(main())
