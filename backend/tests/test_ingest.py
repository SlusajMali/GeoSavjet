from conftest import FakeLLM
from geo.ingest import extract_text, html_to_text, ingest_all, load_sources
from geo.store import SqliteVectorStore


def test_html_tags_are_stripped():
    out = html_to_text("<html><head><style>x{}</style></head><body><h1>Maslina</h1><script>bad()</script>"
                       "<p>Voli sunce &amp; toplinu.</p></body></html>")
    assert "Maslina" in out and "Voli sunce & toplinu." in out
    assert "bad()" not in out and "x{}" not in out


def test_ingest_skips_unreadable_and_unchanged(tmp_path):
    docs = tmp_path / "docs"
    docs.mkdir()
    (docs / "a.txt").write_text("Maslina voli sunce i toplinu, a ne podnosi jak mraz u zimu. " * 20, encoding="utf-8")
    (docs / "broken.pdf").write_bytes(b"not a pdf at all")
    (docs / "image.png").write_bytes(b"\x89PNG")
    store = SqliteVectorStore(tmp_path / "i.sqlite")
    logs: list[str] = []
    n = ingest_all(docs, store, FakeLLM(), sources={"a.txt": {"title": "Test doc", "url": "https://x", "topics": ["kultura"]}},
                   log=logs.append)
    assert n > 0 and store.count() == n
    assert any("UNREADABLE" in line for line in logs)
    hit = store.search(FakeLLM().embed(["maslina mraz"])[0], 1)[0]
    assert hit.chunk.title == "Test doc" and hit.chunk.url == "https://x"
    # second run: unchanged file is not embedded again
    assert ingest_all(docs, store, FakeLLM(), sources={}, log=logs.append) == 0


def test_advisory_json_becomes_sentences(tmp_path):
    p = tmp_path / "advisory.json"
    p.write_text('{"note":"n","municipalities":{"bar":{"name":"Bar","centre":"Bar"}}}', encoding="utf-8")
    assert "Za općinu Bar najbliži regionalni poljoprivredni centar je Bar" in extract_text(p)


def test_sources_extra_fills_gaps(tmp_path):
    (tmp_path / "sources.json").write_text('{"a.pdf":{"title":"A"}}', encoding="utf-8")
    (tmp_path / "sources_extra.json").write_text('{"a.pdf":{"title":"X"},"b.pdf":{"title":"B"}}', encoding="utf-8")
    s = load_sources(tmp_path / "sources.json")
    assert s["a.pdf"]["title"] == "A" and s["b.pdf"]["title"] == "B"
