"""Query rewriting BEFORE the index is hit.

  (a) deterministic: fold diacritics, stem, expand with the synonym groups in data/synonyms.json (Bosnian variants,
      typos, English terms of our English documents) and repair typos against the index vocabulary;
  (b) optional: ask the local model for 2-3 alternative search phrasings (multi-query). Slow, off by default.

The rewrite only changes what is searched. The question the visitor asked, and the answer, are never altered."""
from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable

from . import config, guard, lexical


@dataclass
class Rewritten:
    original: str
    base_terms: list[str]                       # stems of the question itself
    terms: list[str]                            # base terms + expansions + typo repairs (what FTS gets)
    expansions: list[str] = field(default_factory=list)      # surface words added by synonym groups
    corrections: dict[str, str] = field(default_factory=dict)  # misspelt stem -> repaired stem
    dense_text: str = ""                        # text embedded for the vector channel
    variants: list[str] = field(default_factory=list)        # extra LLM phrasings (each searched too)


class SynonymIndex:
    def __init__(self, groups: list[list[str]]):
        self.groups = []
        for g in groups:
            words, phrases, stem_set = [], [], set()
            for term in g:
                f = " ".join(lexical.tokens(term, keep_stop=True))
                if not f:
                    continue
                words.append(term)
                if " " in f:
                    phrases.append(f)
                else:
                    stem_set.add(lexical.stem_token(f))
            self.groups.append({"words": words, "phrases": phrases, "stems": stem_set,
                                "all_stems": {s for w in words for s in lexical.stemmed(w)}})

    @classmethod
    def load(cls, path: Path | str = config.SYNONYMS_PATH) -> "SynonymIndex":
        try:
            data = json.loads(Path(path).read_text(encoding="utf-8"))
            return cls([g for g in data.get("groups", []) if isinstance(g, list)])
        except (OSError, ValueError):
            return cls([])

    def expand(self, question: str) -> tuple[list[str], list[str]]:
        """Returns (extra stemmed terms, surface words added)."""
        toks = lexical.tokens(question, keep_stop=True)
        q_stems = {lexical.stem_token(t) for t in toks if t not in lexical.STOP}
        folded = " " + " ".join(toks) + " "
        extra_stems: list[str] = []
        surface: list[str] = []
        for g in self.groups:
            hit = bool(g["stems"] & q_stems) or any(" " + p + " " in folded for p in g["phrases"])
            if hit:
                extra_stems += sorted(g["all_stems"] - q_stems)
                surface += g["words"]
        return list(dict.fromkeys(extra_stems)), list(dict.fromkeys(surface))


def _edit1(a: str, b: str) -> bool:
    """True if a and b differ by one insertion, deletion, substitution or adjacent transposition."""
    if a == b or abs(len(a) - len(b)) > 1:
        return False
    if len(a) == len(b):
        diff = [i for i in range(len(a)) if a[i] != b[i]]
        if len(diff) == 1:
            return True
        return len(diff) == 2 and diff[1] == diff[0] + 1 and a[diff[0]] == b[diff[1]] and a[diff[1]] == b[diff[0]]
    s, l = (a, b) if len(a) < len(b) else (b, a)
    i = 0
    while i < len(s) and s[i] == l[i]:
        i += 1
    return s[i:] == l[i + 1:]


def correct_typos(stems: list[str], vocab: set[str], df: Callable[[str], int] | None = None,
                  min_df: int = 3) -> dict[str, str]:
    """Stems that never occur in the index are compared with index terms one edit away; the most frequent wins."""
    out: dict[str, str] = {}
    if not vocab:
        return out
    for s in stems:
        if s in vocab or len(s) < 3 or s.isdigit():
            continue
        cands = [v for v in vocab if abs(len(v) - len(s)) <= 1 and (v[:1] == s[:1] or v[-2:] == s[-2:])
                 and _edit1(s, v)]
        if not cands:
            continue
        best = max(cands, key=lambda v: (df(v) if df else 0, -abs(len(v) - len(s))))
        if (df(best) if df else min_df) >= min_df:
            out[s] = best
    return out


class Rewriter:
    def __init__(self, synonyms: SynonymIndex | None = None, typo_min_df: int = 3):
        self.syn = synonyms or SynonymIndex.load()
        self.typo_min_df = typo_min_df          # a repair target must occur in at least this many chunks

    def rewrite(self, question: str, vocab: set[str] | None = None, df: Callable[[str], int] | None = None,
                expand_dense: bool = False) -> Rewritten:
        base = list(dict.fromkeys(lexical.stemmed(question)))
        extra, surface = self.syn.expand(question)
        fixes = correct_typos(base, vocab or set(), df, self.typo_min_df) if vocab else {}
        if fixes:       # a repaired word may itself belong to a synonym group ("mhua" -> "muha" -> fly)
            fixed_q = question
            for wrong, right in fixes.items():
                fixed_q += " " + right
            more, more_surface = self.syn.expand(fixed_q)
            extra = list(dict.fromkeys(extra + more))
            surface = list(dict.fromkeys(surface + more_surface))
        terms = list(dict.fromkeys(base + list(fixes.values()) + extra))
        dense = question
        if expand_dense and surface:
            dense = question + " | " + " ".join(surface[:12])
        return Rewritten(question, base, terms, surface, fixes, dense)


# -- optional model-based multi-query -----------------------------------------------------------------
_LLM_SYSTEM = ("You rewrite a user's question into search queries for a document index about agriculture, climate "
               "and water in Montenegro (documents are in English, Bosnian and Croatian). Output 3 short alternative "
               "search queries, one per line, no numbering, no explanation: the first in Bosnian with the correct "
               "spelling, the second in English, the third the key nouns only. Never answer the question.")


def llm_variants(llm, question: str, max_variants: int = 3) -> list[str]:
    """Ask the chat model for alternative phrasings. Any failure returns [] (retrieval just uses the question)."""
    try:
        raw = llm.chat(_LLM_SYSTEM, question, max_tokens=60)
    except Exception:
        return []
    out = []
    for line in raw.splitlines():
        line = re.sub(r"^[\s\-*\d.)]+", "", line).strip().strip('"')
        if 3 <= len(line) <= 140 and not guard.has_injection(line) and line.lower() != question.lower():
            out.append(line)
    return out[:max_variants]
