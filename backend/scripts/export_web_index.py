"""Export the GEO document index into compact static files for the Cloudflare Pages Function (web/functions/geo).

    C:/geosavjet-venv/Scripts/python.exe backend/scripts/export_web_index.py              # full export
    C:/geosavjet-venv/Scripts/python.exe backend/scripts/export_web_index.py --no-vectors # BM25 only
    C:/geosavjet-venv/Scripts/python.exe backend/scripts/export_web_index.py --fixtures   # test fixtures only

Writes web/public/geo/index.bin (chunks, BM25 postings, synonym groups, lexical rules) and, unless --no-vectors,
web/public/geo/vectors.bin (bge-m3 vectors, int8). The texts come from backend/data/index_v2.sqlite (same chunk ids)
plus every backend/data/own_docs/*.md, always read fresh from disk (an older sqlite copy of the same file is dropped);
those are chunked here and embedded with bge-m3 through Ollama when it runs (otherwise they get a zero vector and are
found by BM25 only). The web retrieval boosts these documents for questions about how the tools work (method intent).

The query side (web/src/agent/server/lexical.ts) reads STOP, SUFFIXES, STEM_LEN and MIN_STEM from the index header,
so the browser-free TypeScript tokenizer and geo/lexical.py cannot drift apart. --fixtures also writes a parity file
(tokenizer outputs for sample sentences) and a tiny index for the vitest unit tests.

Binary layout of index.bin (little-endian):
    "GEOI" | u32 version | u32 header_len | header JSON (utf-8) | zero pad to 4 | sections
    header["sections"][name] = [offset from the start of the sections, byte length]
    sections: term_off u32[T+1], post_off u32[T+1], text_off u32[N+1], doc_len u16[N], chunk_doc u8[N],
              post_chunk u16[P], post_tf u8[P], terms (ascii, sorted), texts (utf-8)
vectors.bin: "GEOV" | u32 n | u32 dims | u32 src_dims | [f32 mean[src_dims] | f32 proj[src_dims*dims] when src_dims > 0]
             | f32 scale[n] | i8 q[n*dims]   (vector i ~= q[i] * scale[i], unit length, in the projected space)
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sqlite3
import struct
import sys
import time
from collections import Counter
from pathlib import Path

import numpy as np

BACKEND = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND))

from geo import config, lexical  # noqa: E402
from geo.chunking import chunk_text  # noqa: E402

WEB = BACKEND.parent / "web"
OUT_DIR = WEB / "public" / "geo"
FIXTURE_DIR = WEB / "src" / "agent" / "server" / "__fixtures__"
MAX_FILE = 25 * 1024 * 1024          # Cloudflare Pages limit per static file


def _pad4(b: bytearray) -> None:
    while len(b) % 4:
        b.append(0)


def _source_meta() -> dict[str, dict]:
    meta: dict[str, dict] = {}
    for name in ("sources_extra.json", "sources.json"):          # sources.json wins
        p = config.DATA_DIR / name
        if p.exists():
            meta.update(json.loads(p.read_text(encoding="utf-8")))
    return meta


def load_chunks(db_path: Path) -> list[dict]:
    db = sqlite3.connect(db_path)
    rows = db.execute("SELECT id, doc, title, url, text FROM chunks ORDER BY id").fetchall()
    return [{"id": r[0], "doc": r[1], "title": r[2] or r[1], "url": r[3] or "", "text": r[4]} for r in rows]


def load_vectors(db_path: Path, model: str, ids: list[int]) -> dict[int, np.ndarray]:
    db = sqlite3.connect(db_path)
    out = {}
    for cid, blob in db.execute("SELECT chunk_id, vec FROM emb WHERE model=?", (model,)):
        out[int(cid)] = np.frombuffer(blob, dtype=np.float32)
    missing = [i for i in ids if i not in out]
    if missing:
        print(f"warning: {len(missing)} chunks have no {model} vector")
    return out


def own_doc_chunks(start_id: int) -> list[dict]:
    """Chunks of every own_docs/*.md, read fresh from disk (title = first line). The caller drops any older copy of
    these documents from the sqlite index, so an edited method document is never shadowed by a stale chunk."""
    meta = _source_meta()
    out = []
    for p in sorted(config.OWN_DOCS_DIR.glob("*.md")):
        text = p.read_text(encoding="utf-8")
        first = text.strip().splitlines()[0].strip("# ").strip()
        m = meta.get(p.name, {})
        for piece in chunk_text(text):
            out.append({"id": start_id + len(out), "doc": p.name, "title": m.get("title") or first,
                        "url": m.get("url", ""), "text": piece})
    return out


def ollama_embed(texts: list[str], model: str) -> list[np.ndarray] | None:
    import httpx
    try:
        r = httpx.post(f"{config.OLLAMA_URL}/api/embed", json={"model": model, "input": texts}, timeout=600)
        r.raise_for_status()
        return [np.asarray(v, dtype=np.float32) for v in r.json()["embeddings"]]
    except Exception as exc:                                       # Ollama is optional here
        print(f"warning: could not embed {len(texts)} new chunks with {model} ({exc}); they get a zero vector")
        return None


def synonym_groups(groups: list | None = None) -> list[dict]:
    """The same groups as geo/rewrite.py SynonymIndex, pre-folded and pre-stemmed for the TypeScript side."""
    if groups is None:
        groups = json.loads(config.DATA_DIR.joinpath("synonyms.json").read_text(encoding="utf-8")).get("groups", [])
    out = []
    for g in groups:
        if not isinstance(g, list):
            continue
        words, phrases, stems = [], [], set()
        for term in g:
            f = " ".join(lexical.tokens(term, keep_stop=True))
            if not f:
                continue
            words.append(term)
            if " " in f:
                phrases.append(f)
            else:
                stems.add(lexical.stem_token(f))
        all_stems = {s for w in words for s in lexical.stemmed(w)}
        out.append({"s": sorted(stems), "p": phrases, "a": sorted(all_stems)})
    return out


def lexical_rules() -> dict:
    return {"stop": sorted(lexical.STOP), "suffixes": list(lexical._SUFFIXES), "stemLen": lexical.STEM_LEN,
            "minStem": lexical.MIN_STEM, "ekavian": lexical.EKAVIAN_FOLD}


def build_index(chunks: list[dict], synonyms: list[dict], extra_header: dict | None = None) -> bytes:
    n = len(chunks)
    if n >= 65536:
        raise SystemExit("more than 65535 chunks: widen post_chunk to u32")
    docs: list[tuple[str, str, str]] = []
    doc_ix: dict[str, int] = {}
    for c in chunks:
        if c["doc"] not in doc_ix:
            doc_ix[c["doc"]] = len(docs)
            docs.append((c["doc"], c["title"], c["url"]))
    if len(docs) > 255:
        raise SystemExit("more than 255 documents: widen chunk_doc to u16")

    tfs = [Counter(lexical.stemmed(c["text"])) for c in chunks]
    doc_len = [min(65535, sum(t.values())) for t in tfs]
    vocab = sorted({t for tf in tfs for t in tf})
    for t in vocab:
        if not t.isascii():
            raise SystemExit(f"non-ascii term {t!r}: the reader compares raw bytes")
    postings: dict[str, list[tuple[int, int]]] = {t: [] for t in vocab}
    for i, tf in enumerate(tfs):
        for t, k in tf.items():
            postings[t].append((i, min(255, k)))

    term_blob = bytearray()
    term_off = [0]
    post_off = [0]
    post_chunk: list[int] = []
    post_tf: list[int] = []
    for t in vocab:
        term_blob += t.encode("ascii")
        term_off.append(len(term_blob))
        for i, k in postings[t]:          # already in chunk order
            post_chunk.append(i)
            post_tf.append(k)
        post_off.append(len(post_chunk))

    text_blob = bytearray()
    text_off = [0]
    for c in chunks:
        text_blob += c["text"].encode("utf-8")
        text_off.append(len(text_blob))

    parts = [
        ("term_off", np.asarray(term_off, dtype="<u4").tobytes()),
        ("post_off", np.asarray(post_off, dtype="<u4").tobytes()),
        ("text_off", np.asarray(text_off, dtype="<u4").tobytes()),
        ("doc_len", np.asarray(doc_len, dtype="<u2").tobytes()),
        ("chunk_doc", np.asarray([doc_ix[c["doc"]] for c in chunks], dtype="u1").tobytes()),
        ("post_chunk", np.asarray(post_chunk, dtype="<u2").tobytes()),
        ("post_tf", np.asarray(post_tf, dtype="u1").tobytes()),
        ("terms", bytes(term_blob)),
        ("texts", bytes(text_blob)),
    ]
    body = bytearray()
    sections = {}
    for name, blob in parts:
        _pad4(body)
        sections[name] = [len(body), len(blob)]
        body += blob

    header = {
        "version": 1,
        "chunks": n,
        "terms": len(vocab),
        "postings": len(post_chunk),
        "avgdl": float(sum(doc_len) / max(1, n)),
        "docs": [list(d) for d in docs],
        "ids": [c["id"] for c in chunks],
        "synonyms": synonyms,
        "lexical": lexical_rules(),
        "sections": sections,
        "built": time.strftime("%Y-%m-%d"),
        **(extra_header or {}),
    }
    hb = bytearray(json.dumps(header, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
    out = bytearray(b"GEOI") + struct.pack("<II", 1, len(hb)) + hb
    _pad4(out)
    return bytes(out + body)


def build_vectors(vectors: list[np.ndarray | None], dims: int, pca: int = 0) -> tuple[bytes, int]:
    """int8 vectors, optionally reduced to `pca` dimensions first (mean-centred PCA fitted on the chunks).
    A full 1024-dim scan costs about 17 ms of CPU per question, over a free Worker's 10 ms budget; 256 dims cost a
    quarter of that, 128 dims (the default) an eighth. Returns (file bytes, stored dims)."""
    n = len(vectors)
    full = np.zeros((n, dims), dtype=np.float32)
    ok = np.zeros(n, dtype=bool)
    for i, v in enumerate(vectors):
        if v is None or v.shape[0] != dims or not np.any(v):
            continue
        full[i] = v / np.linalg.norm(v)
        ok[i] = True
    mean = np.zeros(dims, dtype=np.float32)
    proj = None
    out_dims = dims
    if pca and pca < dims:
        mean = full[ok].mean(axis=0)
        _, _, vt = np.linalg.svd(full[ok] - mean, full_matrices=False)
        proj = vt[:pca].T.astype(np.float32)                       # dims x pca
        full = np.where(ok[:, None], (full - mean) @ proj, 0).astype(np.float32)
        out_dims = pca
    scales = np.zeros(n, dtype="<f4")
    q = np.zeros((n, out_dims), dtype=np.int8)
    for i in range(n):
        if not ok[i]:
            continue
        u = full[i] / (np.linalg.norm(full[i]) or 1)
        s = float(np.max(np.abs(u))) / 127.0
        q[i] = np.clip(np.rint(u / s), -127, 127).astype(np.int8)
        scales[i] = s
    head = b"GEOV" + struct.pack("<III", n, out_dims, dims if proj is not None else 0)
    extra = b"" if proj is None else mean.astype("<f4").tobytes() + proj.astype("<f4").tobytes()
    return head + extra + scales.tobytes() + q.tobytes(), out_dims


def write(path: Path, data: bytes) -> None:
    if len(data) > MAX_FILE:
        raise SystemExit(f"{path.name} is {len(data) / 2**20:.1f} MiB, over the 25 MiB static file limit")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    print(f"wrote {path} ({len(data) / 2**20:.2f} MiB)")


PARITY_SAMPLES = [
    "Koliko je maslina osjetljiva na mraz?",
    "Kako zaštititi voćnjak od proljećnog mraza?",
    "Vinova loza i vinogradarstvo u Crnoj Gori",
    "Đubrenje šljiva, kruška i dunja: koliko i kada?",
    "Cvjetanje i cvetanje, vrijeme i vreme, mlijeko",
    "Frost protection of orchards and vineyards",
    "IPARD III podrške za mlade poljoprivrednike 2021-2027",
    "Navodnjavanje kap po kap u maslinjaku",
    "Šta satelit NE vidi? Mrazne džepove, dubinu tla...",
    "Solarni paneli: prinos 1.468 kWh po kWp, nagib 10°",
    "Hlorofil (NDCI) i mutnoća Skadarskog jezera",
    "ćevapi, žgance, ĐURĐEVDAN i Češka",
]


def write_fixtures() -> None:
    """Parity file + a 6-chunk index with 4-dimensional vectors for web/src/agent/server/*.test.ts."""
    FIXTURE_DIR.mkdir(parents=True, exist_ok=True)
    parity = [{"text": s, "tokens": lexical.tokens(s), "stemmed": lexical.stemmed(s),
               "folded": lexical.fold(s)} for s in PARITY_SAMPLES]
    (FIXTURE_DIR / "lexical-parity.json").write_text(
        json.dumps({"samples": parity}, ensure_ascii=False, indent=1), encoding="utf-8")
    mini = [
        {"id": 11, "doc": "olive.pdf", "title": "Maslinarstvo", "url": "https://example.org/olive",
         "text": "Maslina je osjetljiva na mraz. Temperature ispod minus sedam stepeni oštećuju mlade grane masline."},
        {"id": 12, "doc": "olive.pdf", "title": "Maslinarstvo", "url": "https://example.org/olive",
         "text": "Maslinina muha je glavna štetočina masline na primorju; prati se feromonskim klopkama."},
        {"id": 13, "doc": "frost.pdf", "title": "Frost protection (FAO)", "url": "https://example.org/frost",
         "text": "Frost protection in orchards: sprinklers, wind machines and site selection away from cold air pockets."},
        {"id": 14, "doc": "ipard.pdf", "title": "IPARD III", "url": "",
         "text": "IPARD III podrške za ulaganja u poljoprivredna gazdinstva, mjera 1, za period 2021-2027."},
        {"id": 15, "doc": "vine.pdf", "title": "Vinogradarstvo", "url": "https://example.org/vine",
         "text": "Vinova loza u Crnoj Gori: Vranac i Krstač su glavne sorte, vinogradi su u Podgorici i Crmnici."},
        {"id": 16, "doc": "alati.md", "title": "GeoSavjet: kako rade alati sajta", "url": "",
         "text": "Solarni potencijal: prinos u kWh po kWp računa se unaprijed fizičkim modelom iz terena i zračenja."},
    ]
    vecs = [np.asarray(v, dtype=np.float32) for v in
            ([1, .2, 0, 0], [.8, .5, 0, 0], [.6, 0, .8, 0], [0, 0, 0, 1], [0, 1, 0, .1], [0, 0, 1, .3])]
    syn = synonym_groups([["mraz", "frost"], ["vinova loza", "vinograd", "grapevine"]])
    write(FIXTURE_DIR / "mini-index.bin", build_index(mini, syn, {"vectors": {"model": "fixture", "dims": 4}}))
    write(FIXTURE_DIR / "mini-vectors.bin", build_vectors(vecs, 4)[0])


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--db", default=str(config.DATA_DIR / "index_v2.sqlite"))
    ap.add_argument("--out", default=str(OUT_DIR))
    ap.add_argument("--model", default="bge-m3", help="embedding model whose vectors are exported")
    ap.add_argument("--no-vectors", action="store_true", help="BM25 only, no vectors.bin")
    ap.add_argument("--pca", type=int, default=128, help="reduce vectors to this many dimensions (0 = keep all)")
    ap.add_argument("--fixtures", action="store_true", help="write only the small test fixtures")
    a = ap.parse_args()

    if a.fixtures:
        write_fixtures()
        return
    db = Path(a.db)
    if not db.exists():
        raise SystemExit(f"{db} not found: build it first (backend/README.md, 'Hybrid retrieval')")
    chunks = load_chunks(db)
    own_names = {p.name for p in config.OWN_DOCS_DIR.glob("*.md")}
    stale = sum(1 for c in chunks if c["doc"] in own_names)
    chunks = [c for c in chunks if c["doc"] not in own_names]
    extra = own_doc_chunks(start_id=max(c["id"] for c in chunks) + 1)
    if extra:
        print(f"adding {len(extra)} chunks from own_docs (replacing {stale} older sqlite chunks): "
              f"{sorted({c['doc'] for c in extra})}")
    allc = chunks + extra
    header_extra: dict = {}
    vec_bytes = None
    if not a.no_vectors:
        have = load_vectors(db, a.model, [c["id"] for c in chunks])
        dims = len(next(iter(have.values()))) if have else 0
        if not dims:
            raise SystemExit(f"no {a.model} vectors in {db}; use --no-vectors")
        new = ollama_embed([c["text"] for c in extra], a.model) if extra else []
        vecs = [have.get(c["id"]) for c in chunks] + (new or [None] * len(extra))
        vec_bytes, out_dims = build_vectors(vecs, dims, a.pca)
        header_extra["vectors"] = {"model": a.model, "dims": out_dims, "srcDims": dims,
                                   "sha": hashlib.sha256(vec_bytes).hexdigest()[:12]}
    index = build_index(allc, synonym_groups(), header_extra)
    out = Path(a.out)
    write(out / "index.bin", index)
    if vec_bytes is not None:
        write(out / "vectors.bin", vec_bytes)
    elif (out / "vectors.bin").exists():
        print(f"note: {out / 'vectors.bin'} is left from an earlier export and is now unused (header has no vectors)")


if __name__ == "__main__":
    main()
