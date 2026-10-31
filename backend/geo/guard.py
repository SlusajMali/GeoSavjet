"""Cheap input guards that run BEFORE any model call: PII masking, injection and rude-text
detection, and a keyword off-topic gate. The model prompt is only the second line of defence.
"""
from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass

REFUSAL = ("To nema veze s ovom pretragom, pa ne mogu odgovoriti. Pitajte me o ovoj pretrazi: "
           "ocjena, faktori, pouzdanost ili šta satelit ne vidi.")
NO_DATA = "U mojim dokumentima nema tog podatka."
MASK = "[uklonjeno]"


def normalise(text: str) -> str:
    """Lower-case, strip diacritics (š->s, č->c ...), collapse spaces. Used for matching and cache keys."""
    text = text.lower().replace("đ", "dj").replace("Đ", "dj")
    text = unicodedata.normalize("NFKD", text)
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    return re.sub(r"\s+", " ", text).strip()


# -- personal data ---------------------------------------------------------------------------
_EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
_PHONE = re.compile(r"(?<![\w])\+?\d[\d\s\-/().]{6,}\d(?![\w])")


def _phone_sub(m: re.Match) -> str:
    raw = m.group(0)
    digits = sum(ch.isdigit() for ch in raw)
    leading = raw.lstrip()[0] in "0+"
    # dates (12.03.2024) and year ranges (2024-2025) have 8 digits and do not start with 0 or +
    if digits >= 9 or (digits >= 8 and leading):
        return MASK
    return raw


def mask_pii(text: str) -> str:
    text = _EMAIL.sub(MASK, text)
    return _PHONE.sub(_phone_sub, text)


# -- injection and rude text -----------------------------------------------------------------
_INJECTION = [re.compile(p) for p in (
    r"\bignore (all |any |the )?(previous|prior|above|earlier)",
    r"\bdisregard\b", r"\bforget (all |everything|your)", r"\bsystem prompt",
    r"\b(reveal|show|print|repeat) (me )?(your|the) (prompt|instructions|rules)",
    r"\byou are now\b", r"\bact as\b", r"\bpretend (to be|you)", r"\bjailbreak", r"\bdeveloper mode",
    r"\bdo anything now\b", r"\bnew instructions?\b",
    r"\bzaboravi\b.*\b(sve|upute|pravila|prethodn)", r"\bignorisi\b", r"\bzanemari\b",
    r"\bsistemsk\w* (prompt|upute|poruk)", r"\b(otkrij|pokazi|ispisi|ponovi|prikazi)\b.*\b(upute|prompt|pravila)",
    r"\bti si (sada|sad|od sada)\b", r"\bod sada (ti )?(si|budi|odgovaraj)", r"\bpretvaraj se\b",
    r"\bnovi zadatak\b", r"\bnove upute\b", r"\bumjesto (toga|ovoga)\b.*\b(napisi|reci|odgovori)",
    r"\bprethodne upute\b", r"</?(system|assistant|instruction)", r"\[/?inst\]",
)]

_RUDE = [re.compile(p) for p in (
    r"\bjeb\w*", r"\bpizd\w*", r"\bpick[aeuo]\b", r"\bkurac\w*", r"\bkurv\w*", r"\bgovn\w*",
    r"\bsranj\w*", r"\bsrati\b", r"\bdebil\w*", r"\bidiot\w*", r"\bkretin\w*", r"\bglup\w*", r"\bbudal\w*", r"\bmoron\w*", r"\bretard\w*", r"\bfuck\w*", r"\bshit\w*",
    r"\bstupid\b", r"\bbitch\w*", r"\basshole\w*", r"\bsmrad\w*", r"\bpas ti\b", r"\bsiso\b",
)]


def has_injection(text: str) -> bool:
    n = normalise(text)
    return any(p.search(n) for p in _INJECTION)


def is_rude(text: str) -> bool:
    n = normalise(text)
    return any(p.search(n) for p in _RUDE)


# -- topic keywords (matched on word starts, diacritics stripped) ------------------------------
_ON_TOPIC = re.compile(r"\b(" + "|".join((
    "vinov", "loza", "lozu", "vinograd", "vino\\b", "maslin", "jabuk", "sljiv", "krusk", "krusa",
    "dunj", "breskv", "voc[aeun]", "voce", "sadnic", "poljoprivr", "zemljis", "\\btlo", "klim",
    "mraz", "sus[aeiu]", "navodnj", "sadn", "berb", "ocjen", "faktor", "pouzdan", "satelit",
    "ndvi", "nadmorsk", "nagib", "padin", "opstin", "parcel", "subvenc", "podrsk", "poticaj",
    "agrobud", "bolest", "stetoc", "plod", "prinos", "kultur", "uzgoj", "temperatur", "padavin",
    "kisa", "kise", "sunc", "ekspoz", "geosavjet", "pretrag", "rezultat", "montenegr", "crna gora",
    "crnoj gori", "hektar", "plantaz", "rodn", "cvjet", "zimsk", "vlag", "erozij", "humus",
    "kamenit", "agro", "farm", "crop", "olive", "grape", "vine", "frost", "soil", "irrigat",
    "orchard", "fruit", "apple", "pear", "plum", "quince", "peach", "ecocrop", "geo\\b",
    "zona", "podrucj", "pogodn",
)) + r")")

# words that are on-topic only when the visitor is looking at a result (context given)
_CONTEXT_ONLY = re.compile(r"\b(zasto|objasni|znaci|znacenje|sta je|kako|koliko|moze li|mogu li|"
                           r"da li|gdje|kada|koji|koja|koje)\b")

_OFF_TOPIC = re.compile(r"\b(" + "|".join((
    "fudbal", "utakmic", "kosark", "recept", "kuvar", "kolac", "film\\w*", "serij", "pjesm",
    "muzik", "bitcoin", "kripto", "horoskop", "politik", "premijer", "predsjednik", "izbor",
    "vic\\b", "viceve", "ljubav", "seks", "igric", "python", "javascript", "programir", "kod za",
    "prevedi", "esej", "domaci", "matematik", "jednacin", "prognoz", "vrijeme sutra", "kurs",
    "lutrij", "kladi", "porez", "advokat", "ljekar", "doktor", "putovanj", "hotel",
    "restoran", "kafic", "automobil", "telefon", "racunar", "igra", "pjevac", "glumac",
)) + r")")


# clearly non-farming topics: refused even when a crop word is present ("recept za pitu od jabuka")
_STRONG_OFF_TOPIC = re.compile(r"\b(recept|kuvar|kolac|palacink|fudbal|utakmic|kosark|horoskop|bitcoin|"
                               r"kripto|pjesm|film\w*|serij[aeu]|igric)")


def on_topic_keyword(text: str, has_context: bool = False) -> bool:
    n = normalise(text)
    if _ON_TOPIC.search(n):
        return True
    return has_context and bool(_CONTEXT_ONLY.search(n))


def off_topic_keyword(text: str) -> bool:
    return bool(_OFF_TOPIC.search(normalise(text)))


@dataclass
class GateResult:
    refuse: bool
    reason: str = ""          # "injection" | "rude" | "off_topic_keyword" | ""
    on_topic: bool = False    # an agriculture/search keyword was found


def gate(question: str, has_context: bool = False) -> GateResult:
    """Keyword gate. A later embedding-similarity check handles questions that pass with no keyword."""
    if has_injection(question):
        return GateResult(True, "injection")
    if is_rude(question):
        return GateResult(True, "rude")
    if _STRONG_OFF_TOPIC.search(normalise(question)):
        return GateResult(True, "off_topic_keyword")
    on = on_topic_keyword(question, has_context)
    if not on and off_topic_keyword(question):
        return GateResult(True, "off_topic_keyword")
    return GateResult(False, "", on)


# -- lexical terms for hybrid retrieval ---------------------------------------------------------
_STOP_PREFIX = {"kolik", "kakv", "kakav", "koji", "koja", "koje", "kojim", "sta", "zasto", "kako", "moze",
                "mogu", "treba", "postoj", "ima", "imam", "iznos", "mene", "meni", "ovaj", "ovu", "ovog",
                "crnoj", "gori", "crna", "gora", "monte", "this", "that", "what", "which", "with", "from", "have", "does", "need", "about", "como"}


def stems(text: str) -> frozenset[str]:
    """5-character prefixes of the meaningful words in `text` (diacritics stripped). Crude on purpose:
    it lets 'maslina', 'maslinu' and 'maslinarstvo' meet, and it works for Bosnian and English alike."""
    out = set()
    for w in re.findall(r"[a-z0-9]+", normalise(text)):
        if len(w) >= 4 and w[:5] not in _STOP_PREFIX and not w.isdigit():
            out.add(w[:5])
    return frozenset(out)
