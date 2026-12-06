"""Tests for scripts/34_fetch_mask_sources.py (WFS paging)."""
import importlib.util
import json
from pathlib import Path

import pytest
import requests

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "34_fetch_mask_sources.py"


def _load():
    spec = importlib.util.spec_from_file_location("fetch34", SCRIPT)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def _features(n, start):
    return [{"type": "Feature", "properties": {"id": start + i},
             "geometry": {"type": "Point", "coordinates": [19.0 + i * 1e-4, 42.5]}} for i in range(n)]


def test_wfs_pages_short_last_page():
    m = _load()
    sizes = iter([300, 300, 12, 0])
    calls = []

    def fake(url, params):
        calls.append(dict(params))
        return {"type": "FeatureCollection", "features": _features(next(sizes), params["startIndex"])}

    gdf = m.wfs_pages("https://example.test/wfs", "uzv:test_v", page=300, fetcher=fake)
    assert len(gdf) == 612
    assert [c["startIndex"] for c in calls] == [0, 300, 600, 612]
    assert all(c["count"] == 300 and c["typeNames"] == "uzv:test_v" and c["sortBy"] == "id" for c in calls)
    assert gdf.crs.to_epsg() == 4326
    assert list(gdf["id"][:3]) == [0, 1, 2] and gdf["id"].iloc[-1] == 611


def test_ppcg_missing_session_exits_2_and_writes_nothing(tmp_path, monkeypatch, capsys):
    m = _load()
    monkeypatch.setattr(m, "SESSION", tmp_path / "no-session.txt")
    assert m.main(["--only", "ppcg", "--out", str(tmp_path / "mask")]) == 2
    assert not list((tmp_path / "mask").glob("*.gpkg"))
    assert "eMapa sesija istekla" in capsys.readouterr().err


def _server(total, cap=300, matched=True, ids=None):
    """A WFS that returns at most `cap` features per request; `ids` overrides the id of each row."""
    rows = _features(total, 0)
    for f, i in zip(rows, ids or []):
        f["properties"]["id"] = i
    calls = []

    def fake(url, params):
        calls.append(params["startIndex"])
        a = params["startIndex"]
        out = {"type": "FeatureCollection", "features": rows[a:a + min(cap, params["count"])]}
        if matched:
            out["numberMatched"] = total
        return out

    return fake, calls


@pytest.mark.parametrize("total, cap, matched, starts", [
    (600, 300, True, [0, 300]),                 # exact multiple of the page size
    (600, 300, False, [0, 300, 600]),           # exact multiple, no numberMatched: one empty request
    (250, 100, True, [0, 100, 200]),            # server caps count below the page size
    (250, 100, False, [0, 100, 200, 250]),
    (312, 300, True, [0, 300]),                 # short last page
    (0, 300, True, [0]),
])
def test_wfs_pages_reads_everything(total, cap, matched, starts):
    fake, calls = _server(total, cap, matched)
    gdf = _load().wfs_pages("https://example.test/wfs", "uzv:test_v", page=300, fetcher=fake)
    assert len(gdf) == total and calls == starts


def test_wfs_pages_duplicated_id_does_not_pass_silently():
    fake, _ = _server(3, ids=[1, 1, 2])
    with pytest.raises(SystemExit, match="uzv:test_v.*2.*3"):
        _load().wfs_pages("https://example.test/wfs", "uzv:test_v", fetcher=fake)


def test_wfs_pages_drops_duplicated_id_without_number_matched():
    fake, _ = _server(3, matched=False, ids=[1, 1, 2])
    assert list(_load().wfs_pages("https://example.test/wfs", "uzv:test_v", fetcher=fake)["id"]) == [1, 2]


def test_wfs_pages_keeps_rows_with_null_id():
    fake, _ = _server(3, ids=[None, None, 2])
    assert len(_load().wfs_pages("https://example.test/wfs", "uzv:test_v", fetcher=fake)) == 3


def test_wfs_pages_fewer_than_number_matched_stops_loudly():
    def fake(url, params):
        return {"features": _features(2, 0) if params["startIndex"] == 0 else [], "numberMatched": 5}

    with pytest.raises(SystemExit, match="2.*5"):
        _load().wfs_pages("https://example.test/wfs", "uzv:test_v", fetcher=fake)


def _response(status, payload=None):
    r = requests.Response()
    r.status_code = status
    r.headers["content-type"] = "application/json" if payload is not None else "text/html"
    r._content = json.dumps(payload).encode() if payload is not None else b"<html>"
    return r


def _ppcg(monkeypatch, tmp_path, responses, tiles=1):
    m = _load()
    session = tmp_path / "session.txt"
    session.write_text("cookie: a=b\nuser-agent: test\n", encoding="utf-8")
    monkeypatch.setattr(m, "SESSION", session)
    monkeypatch.setattr(m, "ppcg_tiles", lambda: [(19.0, 42.0, 19.2, 42.2)] * tiles)
    monkeypatch.setattr(m.time, "sleep", lambda s: None)
    it = iter(responses)
    monkeypatch.setattr(requests, "get", lambda *a, **k: next(it))
    return m


def _town_features(m, key="Pravilnik"):
    feats = _features(len(m.TOWN), 0)
    for i, (f, klasa) in enumerate(zip(feats, m.TOWN)):
        f["id"] = i
        f["properties"] = {key: klasa}
    return {"type": "FeatureCollection", "features": feats}


def test_ppcg_retries_5xx(tmp_path, monkeypatch):
    m = _ppcg(monkeypatch, tmp_path, [])
    it = iter([_response(502), _response(503), _response(200, _town_features(m))])
    monkeypatch.setattr(requests, "get", lambda *a, **k: next(it))
    assert len(m.fetch_ppcg(tmp_path)) == 2


def test_ppcg_persistent_5xx_is_not_an_expired_session(tmp_path, monkeypatch):
    m = _ppcg(monkeypatch, tmp_path, [_response(500)] * 3)
    with pytest.raises(requests.exceptions.HTTPError):
        m.fetch_ppcg(tmp_path)
    assert not list(tmp_path.glob("*.gpkg"))


def test_ppcg_missing_pravilnik_column_exits_with_message(tmp_path, monkeypatch):
    m = _ppcg(monkeypatch, tmp_path, [])
    monkeypatch.setattr(requests, "get", lambda *a, **k: _response(200, _town_features(m, key="other")))
    with pytest.raises(SystemExit, match="Pravilnik"):
        m.fetch_ppcg(tmp_path)
    assert not list(tmp_path.glob("*.gpkg"))
