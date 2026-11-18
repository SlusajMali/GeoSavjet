"""Script 19 must never overwrite a good hydro_live.json when ZHMS cannot be read."""
import importlib.util
import json
import sys
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "19_build_water_live.py"


def load(tmp_path, monkeypatch):
    spec = importlib.util.spec_from_file_location("hydro19", SCRIPT)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    out = tmp_path / "water"
    out.mkdir()
    for f in ("lab_2025.json",):
        (out / f).write_bytes((m.OUT / f).read_bytes())
    monkeypatch.setattr(m, "OUT", out)
    monkeypatch.setattr(m, "ssl_context", lambda: None)
    monkeypatch.setattr(m.time, "sleep", lambda _s: None)
    monkeypatch.setattr(sys, "argv", ["19"])
    return m, out


def test_all_stations_failing_exits_nonzero_and_keeps_file(tmp_path, monkeypatch):
    m, out = load(tmp_path, monkeypatch)
    codes = json.loads(m.CFG.read_text(encoding="utf-8"))["hydro_stations"]
    rec = {"lastMs": 1, "V": [[1, 2.0]], "Tv": [], "nowV": [1, 2.0], "nowTv": None}
    # every station has an OLD good record: kept records must not count as fresh data
    good = json.dumps({"generated": "2026-11-17T00:00Z", "stations": {c: rec for c in codes}}).encode()
    (out / "hydro_live.json").write_bytes(good)

    def boom(*a, **k):
        raise OSError("tls: certificate verify failed")

    monkeypatch.setattr(m.urllib.request, "urlopen", boom)
    with pytest.raises(SystemExit) as e:
        m.main()
    assert e.value.code not in (0, None)
    assert "left unchanged" in str(e.value.code), e.value.code
    assert (out / "hydro_live.json").read_bytes() == good
