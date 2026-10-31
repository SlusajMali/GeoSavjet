"""Test doubles. No test here needs Ollama: the model and embedding interface is faked."""
import hashlib
import re
import sys
from pathlib import Path

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from geo.guard import normalise  # noqa: E402
from geo.store import Chunk, SqliteVectorStore  # noqa: E402

DIM = 128


def fake_vector(text: str) -> list[float]:
    """Hashed bag of words: texts sharing words get a high cosine, unrelated texts a low one."""
    v = np.zeros(DIM, dtype=np.float32)
    for w in re.findall(r"[a-z0-9]+", normalise(text)):
        if len(w) > 2:
            v[int(hashlib.md5(w.encode()).hexdigest(), 16) % DIM] += 1.0
    return v.tolist()


class FakeLLM:
    def __init__(self, reply="Maslina voli sunčana i zaklonjena mjesta [1]."):
        self.reply = reply
        self.chat_calls: list[tuple[str, str]] = []
        self.embed_calls = 0
        self.up = True

    def chat(self, system, user, max_tokens=220):
        self.chat_calls.append((system, user))
        return self.reply

    def embed(self, texts, kind="document"):
        self.embed_calls += 1
        return [fake_vector(t) for t in texts]

    def ping(self):
        return self.up


@pytest.fixture
def llm():
    return FakeLLM()


@pytest.fixture
def store(tmp_path, llm):
    s = SqliteVectorStore(tmp_path / "t.sqlite")
    chunks = [
        Chunk("olive.pdf", "Olive guide", "https://x/olive", "olive trees need sunlight and tolerate drought but not hard frost", ["kultura"]),
        Chunk("frost.pdf", "Frost guide", "https://x/frost", "frost protection with wind machines and irrigation water in orchards", ["zemljiste_voda"]),
        Chunk("sub.pdf", "Agro budget", "https://x/sub", "subsidy payments per hectare for vineyards and orchards 250", ["podrske"]),
    ]
    s.add(chunks, [fake_vector(c.text) for c in chunks])
    return s
