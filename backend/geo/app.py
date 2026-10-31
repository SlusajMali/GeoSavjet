"""FastAPI app. Run: uvicorn geo.app:create_app --factory --host 127.0.0.1 --port 8000  (from the backend/ folder)."""
from __future__ import annotations

from typing import Any

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from . import config
from .infra import RateLimiter, Trace
from .llm import LLMError, LLMProvider, make_provider
from .rag import Service
from .hybrid import HybridStore
from .store import SqliteVectorStore, VectorStore


class AskRequest(BaseModel):
    question: str = Field(..., max_length=2000)
    topic: str = "pretraga"
    context: dict[str, Any] | None = None


def client_ip(request: Request) -> str:
    if config.TRUST_PROXY:
        fwd = request.headers.get("x-forwarded-for")
        if fwd:
            return fwd.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def create_app(llm: LLMProvider | None = None, store: VectorStore | None = None,
               trace: Trace | None = None, limiter: RateLimiter | None = None) -> FastAPI:
    llm = llm or make_provider()
    if store is None:
        # the hybrid index (BM25 + several embedding models) when it has been built, else the old single-vector one
        store = (HybridStore(config.HYBRID_DB_PATH) if config.HYBRID and config.HYBRID_DB_PATH.exists()
                 else SqliteVectorStore(config.DB_PATH))
    service = Service(llm, store, trace or Trace(config.TRACE_PATH))
    limiter = limiter or RateLimiter(config.RATE_LIMIT_PER_MIN)

    app = FastAPI(title="GEO Savjetnik", docs_url="/docs")
    app.add_middleware(CORSMiddleware, allow_origins=config.CORS_ORIGINS,
                       allow_methods=["GET", "POST"], allow_headers=["content-type"])
    app.state.service = service

    @app.get("/health")
    def health():
        return {"ok": True, "model_service": llm.ping(), "chunks": store.count(),
                "retrieval": service.retrieval_mode()}

    @app.post("/ask")
    def ask(req: AskRequest, request: Request):
        if not limiter.allow(client_ip(request)):
            return JSONResponse(status_code=429, content={
                "answer": "Previše pitanja u kratkom roku. Pokušajte ponovo za minut.",
                "sources": [], "refused": False})
        try:
            return service.ask(req.question, req.topic, req.context).to_dict()
        except LLMError:
            return JSONResponse(status_code=503, content={
                "answer": "GEO trenutno nije dostupan. Pokušajte kasnije.", "sources": [], "refused": False})

    return app

