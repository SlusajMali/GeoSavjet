"""Tests for scripts/34_fetch_mask_sources.py (WFS paging)."""
import importlib.util
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "34_fetch_mask_sources.py"


def _load():
    spec = importlib.util.spec_from_file_location("fetch34", SCRIPT)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def _features(n, start):
    return [{"type": "Feature", "properties": {"id": start + i},
             "geometry": {"type": "Point", "coordinates": [19.0 + i * 1e-4, 42.5]}} for i in range(n)]


def test_wfs_pages_stops_on_short_page():
    m = _load()
    sizes = iter([300, 300, 12])
    calls = []

    def fake(url, params):
        calls.append(dict(params))
        return {"type": "FeatureCollection", "features": _features(next(sizes), params["startIndex"])}

    gdf = m.wfs_pages("https://example.test/wfs", "uzv:test_v", page=300, fetcher=fake)
    assert len(gdf) == 612
    assert [c["startIndex"] for c in calls] == [0, 300, 600]
    assert all(c["count"] == 300 and c["typeNames"] == "uzv:test_v" and c["sortBy"] == "id" for c in calls)
    assert gdf.crs.to_epsg() == 4326
    assert list(gdf["id"][:3]) == [0, 1, 2] and gdf["id"].iloc[-1] == 611


def test_ppcg_missing_session_exits_2_and_writes_nothing(tmp_path, monkeypatch, capsys):
    m = _load()
    monkeypatch.setattr(m, "SESSION", tmp_path / "no-session.txt")
    assert m.main(["--only", "ppcg", "--out", str(tmp_path / "mask")]) == 2
    assert not list((tmp_path / "mask").glob("*.gpkg"))
    assert "eMapa sesija istekla" in capsys.readouterr().err
