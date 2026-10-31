"""The ONE interface to a language model and an embedding model.

Swap the provider (Google AI Studio, Groq, ...) by writing another class with the same three
methods and returning it from `make_provider`. Nothing else in the backend talks to a model.
"""
from __future__ import annotations

from typing import Protocol

import httpx

from . import config


class LLMError(RuntimeError):
    """The model service is unreachable or returned garbage."""


class LLMProvider(Protocol):
    def chat(self, system: str, user: str, max_tokens: int = 220) -> str: ...

    def embed(self, texts: list[str], kind: str = "document") -> list[list[float]]: ...

    def ping(self) -> bool: ...


class OllamaProvider:
    """Local Ollama over HTTP. CPU only on the dev laptop, so prompts stay short."""

    def __init__(self, url: str = config.OLLAMA_URL, chat_model: str = config.CHAT_MODEL,
                 embed_model: str = config.EMBED_MODEL, timeout: float = config.CHAT_TIMEOUT_S):
        self.url = url.rstrip("/")
        self.chat_model = chat_model
        self.embed_model = embed_model
        self._http = httpx.Client(timeout=timeout)

    def with_embed_model(self, model: str) -> "OllamaProvider":
        """A sibling provider that embeds with another model (the hybrid index may use bge-m3)."""
        if model == self.embed_model:
            return self
        other = OllamaProvider(self.url, self.chat_model, model)
        other._http = self._http
        return other

    def chat(self, system: str, user: str, max_tokens: int = 220) -> str:
        body = {
            "model": self.chat_model,
            "stream": False,
            "keep_alive": "30m",
            "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
            "options": {"temperature": 0.1, "num_predict": max_tokens, "num_ctx": 3072},
        }
        try:
            r = self._http.post(f"{self.url}/api/chat", json=body)
            r.raise_for_status()
            return r.json()["message"]["content"].strip()
        except (httpx.HTTPError, KeyError, ValueError) as exc:
            raise LLMError(f"chat failed: {exc}") from exc

    def embed(self, texts: list[str], kind: str = "document") -> list[list[float]]:
        # nomic-embed-text expects a task prefix; bge-m3 and most multilingual models take plain text.
        if self.embed_model.startswith("nomic-embed"):
            prefix = "search_query: " if kind == "query" else "search_document: "
        else:
            prefix = ""
        try:
            r = self._http.post(f"{self.url}/api/embed",
                                json={"model": self.embed_model, "input": [prefix + t for t in texts],
                                      "keep_alive": "30m"})
            r.raise_for_status()
            vecs = r.json()["embeddings"]
            if len(vecs) != len(texts):
                raise ValueError("embedding count mismatch")
            return vecs
        except (httpx.HTTPError, KeyError, ValueError) as exc:
            raise LLMError(f"embed failed: {exc}") from exc

    def ping(self) -> bool:
        try:
            return self._http.get(f"{self.url}/api/tags", timeout=3).status_code == 200
        except httpx.HTTPError:
            return False


def make_provider() -> LLMProvider:
    """Single place that picks the provider. Add e.g. GoogleAIStudioProvider here later."""
    return OllamaProvider()
