"""Split text into overlapping chunks of roughly `size` characters, preferring sentence/word edges."""
from __future__ import annotations

import re

from . import config


def clean_text(text: str) -> str:
    text = text.replace("\x00", " ")
    text = re.sub(r"<!--.*?-->", " ", text, flags=re.S)  # source notes in own_docs/*.md are for maintainers, not GEO
    text = re.sub(r"-\n(?=[a-z])", "", text)        # join words hyphenated at line end
    text = re.sub(r"[ \t\r\f\v]+", " ", text)
    text = re.sub(r"\n\s*\n+", "\n\n", text)
    text = re.sub(r"(?<!\n)\n(?!\n)", " ", text)     # single newline -> space
    return text.strip()


def chunk_text(text: str, size: int = config.CHUNK_CHARS, overlap: int = config.CHUNK_OVERLAP) -> list[str]:
    if size <= overlap:
        raise ValueError("size must be larger than overlap")
    text = clean_text(text)
    chunks: list[str] = []
    n = len(text)
    start = 0
    while start < n:
        end = min(start + size, n)
        if end < n:
            # look for a sentence end, then a space, in the last 25% of the window
            window_start = start + int(size * 0.75)
            cut = max(text.rfind(". ", window_start, end), text.rfind("\n", window_start, end))
            if cut == -1:
                cut = text.rfind(" ", window_start, end)
            if cut != -1:
                end = cut + 1
        piece = text[start:end].strip()
        if len(piece) >= 40:                          # drop tiny fragments (page numbers, headers)
            chunks.append(piece)
        if end >= n:
            break
        nxt = end - overlap
        if nxt <= start:                              # always move forward
            nxt = end
        # start the next chunk on a word boundary
        sp = text.find(" ", nxt, end)
        start = sp + 1 if sp != -1 else nxt
    return chunks
