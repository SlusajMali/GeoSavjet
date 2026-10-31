import pytest

from conftest import fake_vector
from geo.chunking import chunk_text, clean_text
from geo.store import Chunk, SqliteVectorStore


def test_chunks_respect_size_and_overlap():
    text = " ".join(f"Sentence number {i} about olive trees." for i in range(200))
    chunks = chunk_text(text, size=800, overlap=150)
    assert len(chunks) > 5
    assert all(len(c) <= 800 for c in chunks)
    # consecutive chunks share text (overlap)
    for a, b in zip(chunks, chunks[1:]):
        assert b[:30] in a, "next chunk must start inside the previous one"


def test_chunks_cover_whole_text():
    text = " ".join(f"w{i}" for i in range(2000))
    chunks = chunk_text(text, size=300, overlap=50)
    joined = " ".join(chunks)
    for i in (0, 500, 1999):
        assert f"w{i}" in joined
    assert chunks[0].startswith("w0") and chunks[-1].endswith("w1999")


def test_short_text_is_single_chunk_and_tiny_fragments_are_dropped():
    assert chunk_text("A short but real sentence about vineyards in Montenegro.") != []
    assert len(chunk_text("A short but real sentence about vineyards in Montenegro.")) == 1
    assert chunk_text("12") == []
    assert chunk_text("") == []


def test_overlap_must_be_smaller_than_size():
    with pytest.raises(ValueError):
        chunk_text("text", size=100, overlap=100)


def test_clean_text_joins_hyphenation_and_lines():
    assert clean_text("vine-\nyard grows\nwell") == "vineyard grows well"


def test_retrieval_ordering(store):
    hits = store.search(fake_vector("how do olive trees handle frost"), 3)
    assert [h.chunk.doc for h in hits][0] == "olive.pdf"
    scores = [h.score for h in hits]
    assert scores == sorted(scores, reverse=True)


def test_topic_boost_reorders_close_results(tmp_path):
    s = SqliteVectorStore(tmp_path / "b.sqlite")
    a = Chunk("a.pdf", "A", None, "water irrigation orchard", [])
    b = Chunk("b.pdf", "B", None, "water irrigation orchard", ["zemljiste_voda"])
    s.add([a, b], [fake_vector(a.text), fake_vector(b.text)])
    assert s.search(fake_vector("water irrigation"), 2, "zemljiste_voda")[0].chunk.doc == "b.pdf"


def test_store_replace_doc_and_hash(tmp_path):
    s = SqliteVectorStore(tmp_path / "c.sqlite")
    c = Chunk("a.pdf", "A", None, "alpha beta gamma", [])
    s.add([c], [fake_vector(c.text)])
    s.set_doc_hash("a.pdf", "h1")
    assert s.count() == 1 and s.doc_hash("a.pdf") == "h1"
    s.delete_doc("a.pdf")
    assert s.count() == 0 and s.doc_hash("a.pdf") is None
    assert s.search(fake_vector("alpha"), 3) == []
