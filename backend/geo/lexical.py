"""Lexical side of hybrid retrieval: diacritic folding, light Bosnian/Croatian/Serbian + English stemming
and stop words. Used both when the FTS5 index is written and when a query is turned into an FTS5 query,
so the two always agree. Crude on purpose (a suffix stripper plus a prefix cut), no external stemmer."""
from __future__ import annotations

import re

from .guard import normalise

# prefix length after suffix stripping; "maslina", "maslinu", "maslinarstvo" all meet as "maslin"
STEM_LEN = 6
MIN_STEM = 3

# Function words, folded (no diacritics). Bosnian/Croatian/Serbian + English + a few Italian/Spanish leftovers.
STOP = frozenset("""
a ali ako am an and are as at be been bi bih bila bile bili bilo bio biti bit but by can da dok do du e for from
ga gdje had has have he her his how i ili im ih in is it ja je jer jesam jesi jeste jesu ju kad kada kako kao koja
koje koji kojim kojem koju kroz li ma me mi mnogo moj moze mozemo mogu moram na nad nakon nam nas ne nego nema
neki nesto ni nije nisam nisu niti no o od on ona one oni ono or os pa po pod pored pre prije preko pri s sa sam
sebe se si smo su sve svi sta svoj ta tako taj tamo te tebe ti to tu u uz uzimajuci va vas vi vise za zasto zbog ze
that the their them then there these they this those to too ce ce cu cemo cete be was were what when where which
while who why will with would you your se sto stoje treba trebam trebamo bi li dali dal jel
koliko kolika kolik kakav kakva kakvo kakve kakvi koliki ovo ovaj ova ove ovi ovu ovog ovom tog toga tom ta tih
""".split())

# longest first; applied once
_SUFFIXES = sorted("""
ovima evima ovih evih ovog evog ovom evom ovoj evoj ijama ijima ama ima ata ica ice icu ici
stvo stva stvu stvom oga ome emu ova ove evi ovi ije iju ija
ations ation ments ment ings ing ies ied ed es ly er ers
og om em im ih oj ev ov
a e i o u s
""".split(), key=len, reverse=True)

_WORD = re.compile(r"[a-z0-9]+")
# ijekavian -> ekavian ("vrijeme"/"vreme", "cvjetanje"/"cvetanje"), so Montenegrin and Serbian spellings meet.
# Applied identically to documents and queries, so it only ever merges spellings.
EKAVIAN_FOLD = True
_IJE = re.compile(r"ije|(?<=[bcdfghklmnprstvz])je")


def _ekavian(w: str) -> str:
    return _IJE.sub("e", w) if EKAVIAN_FOLD else w


def fold(text: str) -> str:
    """Lower-case and strip diacritics (č ć š ž đ and anything NFKD-decomposable)."""
    return normalise(text)


def stem_token(w: str) -> str:
    if len(w) <= MIN_STEM or w.isdigit():
        return w
    for suf in _SUFFIXES:
        if w.endswith(suf) and len(w) - len(suf) >= MIN_STEM:
            w = w[: -len(suf)]
            break
    return w[:STEM_LEN]


def tokens(text: str, keep_stop: bool = False) -> list[str]:
    """Folded word list (no stemming)."""
    ws = _WORD.findall(fold(text))
    if not keep_stop:
        ws = [w for w in ws if w not in STOP and len(w) > 1]
    return [_ekavian(w) for w in ws]


def stemmed(text: str) -> list[str]:
    return [stem_token(w) for w in tokens(text)]


def index_body(text: str) -> str:
    """What is written into the FTS5 `body` column for one chunk."""
    return " ".join(stemmed(text))


def fts_query(terms: list[str]) -> str:
    """OR query over already-stemmed terms. Each term is quoted, so FTS5 syntax characters cannot leak in."""
    uniq = list(dict.fromkeys(t for t in terms if t))
    return " OR ".join('"' + t.replace('"', "") + '"' for t in uniq)
