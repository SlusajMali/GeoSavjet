"""Cross-encoder re-ranking on CPU with onnxruntime (no PyTorch). A cross-encoder reads question and passage
together, so it judges relevance far better than the embedding distance used to fetch the candidates, but it is
slower, so it only sees the ~20 best fused candidates.

Models live in backend/data/models/<name>/ (git-ignored, see README for the download command)."""
from __future__ import annotations

import math
import os
import time
from pathlib import Path
from typing import Protocol

from . import config


class Reranker(Protocol):
    name: str

    def score(self, query: str, passages: list[str]) -> list[float]: ...


class OnnxCrossEncoder:
    """Loads `model_dir/<onnx_file>` + `tokenizer.json`. Output is the raw logit (higher = more relevant)."""

    def __init__(self, model_dir: Path | str, onnx_file: str = "model_quint8_avx2.onnx",
                 max_len: int = 384, threads: int | None = None, name: str | None = None):
        import onnxruntime as ort
        from tokenizers import Tokenizer

        d = Path(model_dir)
        self.name = name or d.name
        self.max_len = max_len
        self._tok = Tokenizer.from_file(str(d / "tokenizer.json"))
        self._tok.enable_truncation(max_length=max_len, strategy="only_second")
        self._tok.enable_padding()
        so = ort.SessionOptions()
        so.intra_op_num_threads = threads or max(1, min(8, (os.cpu_count() or 4) // 2))
        so.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
        self._sess = ort.InferenceSession(str(d / onnx_file), so, providers=["CPUExecutionProvider"])
        self._inputs = {i.name for i in self._sess.get_inputs()}
        self.last_ms = 0.0

    def score(self, query: str, passages: list[str], batch: int = 10) -> list[float]:
        import numpy as np

        t0 = time.perf_counter()
        out: list[float] = []
        for i in range(0, len(passages), batch):
            enc = self._tok.encode_batch([(query, p) for p in passages[i:i + batch]])
            feed = {"input_ids": np.array([e.ids for e in enc], dtype=np.int64),
                    "attention_mask": np.array([e.attention_mask for e in enc], dtype=np.int64)}
            if "token_type_ids" in self._inputs:
                feed["token_type_ids"] = np.array([e.type_ids for e in enc], dtype=np.int64)
            logits = self._sess.run(None, {k: v for k, v in feed.items() if k in self._inputs})[0]
            out += [float(x) for x in np.asarray(logits).reshape(len(enc), -1)[:, 0]]
        self.last_ms = (time.perf_counter() - t0) * 1000
        return out


def sigmoid(x: float) -> float:
    return 1.0 / (1.0 + math.exp(-max(-50.0, min(50.0, x))))


def make_reranker(name: str | None = None) -> Reranker | None:
    """Build the configured reranker, or None when it is switched off or the model files are missing."""
    name = name or config.RERANK_MODEL
    if not name or name == "none":
        return None
    d = config.MODELS_DIR / name
    onnx = {"mmarco-mminilm": "model_quint8_avx2.onnx", "jina-reranker-v2": "model_int8.onnx"}.get(name)
    if onnx is None or not (d / onnx).exists():
        return None
    try:
        return OnnxCrossEncoder(d, onnx, name=name, max_len=config.RERANK_MAXLEN)
    except Exception:          # a broken model file must not take the service down: fall back to no rerank
        return None
