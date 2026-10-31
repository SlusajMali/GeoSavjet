"""Read documents, chunk, embed, store. Used by scripts/ingest.py. Handles whatever is present and
skips files it cannot read. Re-running only re-embeds files whose content changed."""
from __future__ import annotations

import hashlib
import html
import json
import re
import sys
from html.parser import HTMLParser
from pathlib import Path

from . import config
from .chunking import chunk_text
from .llm import LLMProvider
from .store import Chunk, VectorStore

SUPPORTED = {".pdf", ".html", ".htm", ".txt", ".md", ".json"}
# bookkeeping files that sit next to the documents but are not documents
IGNORED_NAMES = {"sources.md", "readme.md"}


class _TextExtractor(HTMLParser):
    SKIP = {"script", "style", "noscript", "svg", "head", "nav", "footer"}

    def __init__(self):
        super().__init__()
        self.parts: list[str] = []
        self._skip = 0

    def handle_starttag(self, tag, attrs):
        if tag in self.SKIP:
            self._skip += 1
        elif tag in {"p", "br", "div", "li", "tr", "h1", "h2", "h3", "h4"}:
            self.parts.append("\n")

    def handle_endtag(self, tag):
        if tag in self.SKIP and self._skip:
            self._skip -= 1

    def handle_data(self, data):
        if not self._skip:
            self.parts.append(data)


def html_to_text(raw: str) -> str:
    p = _TextExtractor()
    p.feed(raw)
    return html.unescape("".join(p.parts))


def pdf_to_text(path: Path) -> str:
    from pypdf import PdfReader
    reader = PdfReader(str(path))
    pages = []
    for page in reader.pages:
        try:
            pages.append(page.extract_text() or "")
        except Exception:                      # one broken page must not lose the document
            continue
    return "\n\n".join(pages)


def advisory_to_text(data: dict) -> str:
    """web/public/data/advisory.json: nearest regional agricultural centre per municipality."""
    lines = [data.get("note", "")]
    for m in (data.get("municipalities") or {}).values():
        lines.append(f"Za općinu {m.get('name')} najbliži regionalni poljoprivredni centar je "
                     f"{m.get('centre')} (po vazdušnoj udaljenosti).")
    if data.get("contact_url"):
        lines.append(f"Aktuelni kontakti: {data['contact_url']}")
    return "\n".join(lines)


def extract_text(path: Path) -> str:
    ext = path.suffix.lower()
    if ext == ".pdf":
        return pdf_to_text(path)
    if ext in {".html", ".htm"}:
        return html_to_text(path.read_text(encoding="utf-8", errors="ignore"))
    if ext in {".txt", ".md"}:
        return path.read_text(encoding="utf-8", errors="ignore")
    if ext == ".json":
        data = json.loads(path.read_text(encoding="utf-8"))
        if isinstance(data, dict) and "municipalities" in data:
            return advisory_to_text(data)
        return ""
    return ""


def file_hash(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def _read_json(path: Path) -> dict:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def load_sources(path: Path = config.SOURCES_PATH) -> dict:
    """sources.json wins; sources_extra.json (written by whoever adds documents) fills the gaps."""
    extra = _read_json(path.with_name("sources_extra.json"))
    return {**extra, **_read_json(path)}


def ingest_file(path: Path, store: VectorStore, llm: LLMProvider, sources: dict,
                batch: int = 16, log=print) -> int:
    """Returns number of chunks stored (0 if skipped or unreadable)."""
    name = path.name
    digest = file_hash(path)
    if store.doc_hash(name) == digest:
        log(f"  skip (unchanged): {name}")
        return 0
    try:
        text = extract_text(path)
    except Exception as exc:
        log(f"  UNREADABLE, skipped: {name} ({type(exc).__name__}: {exc})")
        return 0
    texts = chunk_text(text)
    if not texts:
        log(f"  no text found, skipped: {name}")
        return 0
    meta = sources.get(name, {})
    title = meta.get("title") or path.stem.replace("_", " ")
    chunks = [Chunk(doc=name, title=title, url=meta.get("url"), text=t, topics=meta.get("topics", []))
              for t in texts]
    store.delete_doc(name)
    vectors: list[list[float]] = []
    for i in range(0, len(chunks), batch):
        vectors += llm.embed([c.text for c in chunks[i:i + batch]], kind="document")
        print(f"\r  {name}: {min(i + batch, len(chunks))}/{len(chunks)} chunks", end="", file=sys.stderr)
    print(file=sys.stderr)
    store.add(chunks, vectors)
    store.set_doc_hash(name, digest)
    log(f"  ok: {name} -> {len(chunks)} chunks")
    return len(chunks)


def ingest_all(docs_dir: Path, store: VectorStore, llm: LLMProvider, sources: dict | None = None,
               extra_files: list[Path] | None = None, log=print) -> int:
    sources = sources if sources is not None else load_sources()
    files = sorted(p for p in docs_dir.glob("*") if p.is_file() and p.suffix.lower() in SUPPORTED and p.name.lower() not in IGNORED_NAMES) \
        if docs_dir.exists() else []
    files += [p for p in (extra_files or []) if p.exists()]
    if not files:
        log(f"No documents found in {docs_dir}")
    total = 0
    for p in files:
        total += ingest_file(p, store, llm, sources, log=log)
    log(f"Done. {store.count()} chunks in the index.")
    return total
